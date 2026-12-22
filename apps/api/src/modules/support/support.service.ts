import { Injectable, NotFoundException } from '@nestjs/common';
import type { Request } from 'express';
import mongoose, { Types } from 'mongoose';
import type { Actor } from '../../common/actor';
import { AuditService } from '../identity/audit.service';
import { parseTicketInput } from './support.rules';
import { SupportRepository } from './support.repository';

@Injectable()
export class SupportService {
  constructor(
    private readonly repo: SupportRepository,
    private readonly audit: AuditService,
  ) {}
  async create(actor: Actor, request: Request, body: unknown) {
    const input = parseTicketInput(body);
    const session = await mongoose.startSession();
    try {
      return await session.withTransaction(async () => {
        const ticket = await this.repo.create(
          actor,
          {
            partnerId: new Types.ObjectId(actor.partnerId),
            createdBy: new Types.ObjectId(actor.userId),
            ...input,
            ...(input.orderId ? { orderId: new Types.ObjectId(input.orderId) } : {}),
            status: 'open',
          },
          session,
        );
        await this.audit.record(
          request,
          {
            action: 'ticket.created',
            entity: 'support_ticket',
            entityId: String(ticket._id),
            after: { category: ticket.category, status: ticket.status },
          },
          session,
        );
        return this.safe(ticket);
      });
    } finally {
      await session.endSession();
    }
  }
  async list(actor: Actor, query: Record<string, unknown>) {
    const page =
      Number.isSafeInteger(Number(query.page)) && Number(query.page) > 0 ? Number(query.page) : 1;
    const pageSize = Math.min(
      100,
      Number.isSafeInteger(Number(query.pageSize)) && Number(query.pageSize) > 0
        ? Number(query.pageSize)
        : 25,
    );
    const result = await this.repo.list(actor, page, pageSize);
    return { ...result, items: result.items.map((item) => this.safe(item)) };
  }
  async detail(actor: Actor, id: string) {
    const ticket = await this.repo.find(actor, id);
    if (!ticket) throw new NotFoundException('Ticket not found.');
    return this.safe(ticket);
  }
  private safe(ticket: {
    _id: unknown;
    category: string;
    description: string;
    status: string;
    orderId?: unknown;
    createdAt: Date;
    updatedAt: Date;
  }) {
    return {
      reference: `ticket-${String(ticket._id).slice(-7)}`,
      category: ticket.category,
      description: ticket.description,
      status: ticket.status,
      ...(ticket.orderId ? { orderLinked: true } : {}),
      createdAt: new Date(ticket.createdAt).toISOString(),
      updatedAt: new Date(ticket.updatedAt).toISOString(),
    };
  }
}
