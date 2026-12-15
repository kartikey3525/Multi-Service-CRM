import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import type { Actor } from '../../common/actor';
import { LeadRepository } from './lead.repository';
import { normalizeLeadSearch } from './lead.transitions';

const createInput = z
  .object({
    name: z.string().trim().min(2).max(160),
    businessName: z.string().trim().min(1).max(160),
    mobile: z.string().trim().min(7).max(32),
    email: z.union([z.string().trim().email().max(254), z.literal('')]).optional(),
    source: z.string().trim().min(1).max(80),
  })
  .strict();
const stageInput = z
  .object({ stage: z.enum(['new', 'contacted', 'qualified', 'won', 'lost']) })
  .strict();
const activityInput = z
  .object({
    type: z.enum(['note', 'call', 'email', 'meeting']),
    body: z.string().trim().min(1).max(4000),
  })
  .strict();

@Injectable()
export class LeadService {
  constructor(private readonly leads: LeadRepository) {}

  list(actor: Actor, stage?: string, search?: string) {
    const parsedStage =
      stage && ['new', 'contacted', 'qualified', 'won', 'lost'].includes(stage)
        ? (stage as never)
        : undefined;
    const filter = parsedStage
      ? {
          stage: parsedStage,
          ...(normalizeLeadSearch(search) ? { search: normalizeLeadSearch(search) } : {}),
        }
      : normalizeLeadSearch(search)
        ? { search: normalizeLeadSearch(search) }
        : {};
    return this.leads.list(actor, filter);
  }

  async create(actor: Actor, body: unknown) {
    const parsed = createInput.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Lead details are invalid.');
    const input = parsed.data.email
      ? {
          name: parsed.data.name,
          businessName: parsed.data.businessName,
          mobile: parsed.data.mobile,
          source: parsed.data.source,
          email: parsed.data.email,
        }
      : {
          name: parsed.data.name,
          businessName: parsed.data.businessName,
          mobile: parsed.data.mobile,
          source: parsed.data.source,
        };
    return this.leads.create(actor, input);
  }

  async transition(actor: Actor, id: string, body: unknown) {
    const parsed = stageInput.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Lead stage is invalid.');
    const lead = await this.leads.transition(actor, id, parsed.data.stage);
    if (!lead) throw new NotFoundException('Lead not found.');
    return lead;
  }

  async activity(actor: Actor, id: string, body: unknown) {
    const parsed = activityInput.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Lead activity is invalid.');
    const activity = await this.leads.addActivity(actor, id, parsed.data);
    if (!activity) throw new NotFoundException('Lead not found.');
    return activity;
  }

  async convert(actor: Actor, id: string) {
    const customer = await this.leads.convert(actor, id);
    if (!customer) throw new NotFoundException('Lead not found.');
    return customer;
  }
}
