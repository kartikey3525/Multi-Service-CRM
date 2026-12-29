import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { z } from 'zod';
import type { Actor } from '../../common/actor';
import { CustomerRepository } from './customer.repository';
import { customerCsvExport, parseCustomerCsv } from './customer.csv';
import type { Request } from 'express';
import { AuditService } from '../identity/audit.service';

const customerInput = z
  .object({
    fullName: z.string().trim().min(1).max(160),
    mobile: z.string().trim().min(7).max(24),
    email: z.union([z.string().trim().email().max(254), z.literal('')]).optional(),
    consent: z.boolean(),
  })
  .strict();
const businessInput = z
  .object({
    legalName: z.string().trim().min(1).max(160),
    gstin: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/),
  })
  .strict();
const noteInput = z.object({ body: z.string().trim().min(1).max(4000) }).strict();

@Injectable()
export class CustomerService {
  constructor(
    @Inject(CustomerRepository) private readonly customers: CustomerRepository,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  list(actor: Actor) {
    return this.customers.list(actor);
  }

  async exportCsv(actor: Actor, request: Request) {
    const rows = await this.customers.list(actor);
    await this.audit.record(request, {
      action: 'customer.csv_exported',
      entity: 'crm_customer',
      after: { count: rows.length },
    });
    return { csv: customerCsvExport(rows), count: rows.length };
  }

  async importCsv(actor: Actor, request: Request, csv: string) {
    const parsed = parseCustomerCsv(csv);
    const result = await this.customers.importRows(actor, parsed.rows);
    await this.audit.record(request, {
      action: 'customer.csv_imported',
      entity: 'crm_customer',
      after: {
        imported: result.imported.length,
        skipped: result.skipped.length,
        errors: parsed.errors.length,
      },
    });
    return { imported: result.imported.length, skipped: result.skipped, errors: parsed.errors };
  }

  async create(actor: Actor, body: unknown) {
    const parsed = customerInput.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Customer details are invalid.');
    const input = parsed.data.email
      ? {
          fullName: parsed.data.fullName,
          mobile: parsed.data.mobile,
          consent: parsed.data.consent,
          email: parsed.data.email,
        }
      : {
          fullName: parsed.data.fullName,
          mobile: parsed.data.mobile,
          consent: parsed.data.consent,
        };
    return this.customers.create(actor, input);
  }

  async detail(actor: Actor, id: string) {
    const result = await this.customers.detail(actor, id);
    if (!result) throw new NotFoundException('Customer not found.');
    return result;
  }

  async addBusiness(actor: Actor, id: string, body: unknown) {
    const parsed = businessInput.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Business GSTIN details are invalid.');
    try {
      const result = await this.customers.addBusiness(actor, id, parsed.data);
      if (!result) throw new NotFoundException('Customer not found.');
      return result;
    } catch (error) {
      if ((error as { code?: number }).code === 11000)
        throw new ConflictException('GSTIN already exists for this customer.');
      throw error;
    }
  }

  async addNote(actor: Actor, id: string, body: unknown) {
    const parsed = noteInput.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Note is invalid.');
    const result = await this.customers.addNote(actor, id, parsed.data);
    if (!result) throw new NotFoundException('Customer not found.');
    return result;
  }
}
