import { BadRequestException, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import mongoose from 'mongoose';
import type { Actor } from '../../common/actor';
import { AuditService } from '../identity/audit.service';
import { NotificationRepository } from './notification.repository';
import { parseNotificationQuery, parsePreference } from './notification.rules';
@Injectable()
export class NotificationService {
  constructor(
    private readonly repo: NotificationRepository,
    private readonly audit: AuditService,
  ) {}
  list(actor: Actor, query: Record<string, unknown>) {
    const q = parseNotificationQuery(query);
    return this.repo.list(actor, q.page, q.pageSize);
  }
  async read(actor: Actor, request: Request, id: string) {
    if (id !== 'all' && !mongoose.isValidObjectId(id))
      throw new BadRequestException('Invalid notification id.');
    const updated = await this.repo.markRead(actor, id);
    await this.audit.record(request, {
      action: 'notification.read',
      entity: 'notification',
      entityId: id,
    });
    return { updated };
  }
  preferences(actor: Actor) {
    return this.repo.preferences(actor);
  }
  async setPreference(actor: Actor, request: Request, body: unknown) {
    const input = parsePreference(body);
    const session = await mongoose.startSession();
    try {
      return await session.withTransaction(async () => {
        const preference = await this.repo.preference(
          actor,
          input.type,
          input.emailEnabled,
          session,
        );
        await this.audit.record(
          request,
          {
            action: 'notification.preference.updated',
            entity: 'notification_preference',
            entityId: String((preference as { _id?: unknown } | null)?._id ?? ''),
            after: input,
          },
          session,
        );
        return preference;
      });
    } finally {
      await session.endSession();
    }
  }
}
