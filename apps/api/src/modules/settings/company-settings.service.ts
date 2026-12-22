import { Injectable } from '@nestjs/common';
import type { Request } from 'express';
import type { Actor } from '../../common/actor';
import { AuditService } from '../identity/audit.service';
import { CompanySettingsRepository } from './company-settings.repository';
import { parseCompanySettings } from './company-settings.rules';
@Injectable()
export class CompanySettingsService {
  constructor(
    private readonly repo: CompanySettingsRepository,
    private readonly audit: AuditService,
  ) {}
  get(actor: Actor) {
    return this.repo.get(actor);
  }
  async put(actor: Actor, request: Request, body: unknown) {
    const input = parseCompanySettings(body);
    const before = await this.repo.get({ ...actor, permissions: new Set(['settings.read']) });
    const after = await this.repo.put(actor, input);
    await this.audit.record(request, {
      action: 'company_settings.updated',
      entity: 'company_settings',
      entityId: String(after?._id),
      before,
      after: input,
    });
    return after;
  }
}
