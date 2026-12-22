import { Injectable } from '@nestjs/common';
import type { Request } from 'express';
import type { Actor } from '../../common/actor';
import { AuditService } from '../identity/audit.service';
import { ContentRepository } from './content.repository';
import { parseContentInput } from './content.rules';
@Injectable()
export class ContentService {
  constructor(
    private readonly repo: ContentRepository,
    private readonly audit: AuditService,
  ) {}
  async create(actor: Actor, request: Request, body: unknown) {
    const input = parseContentInput(body);
    const item = await this.repo.create(actor, input);
    await this.audit.record(request, {
      action: 'content.created',
      entity: 'content_item',
      entityId: String(item?._id),
      after: { title: input.title, type: input.type, status: input.status },
    });
    return item;
  }
  adminList(actor: Actor) {
    return this.repo.adminList(actor);
  }
  published(actor: Actor) {
    return this.repo.published(actor);
  }
}
