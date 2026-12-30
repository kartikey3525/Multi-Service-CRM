import { ForbiddenException, Injectable } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import { Types } from 'mongoose';
import type { Actor } from '../../common/actor';
import { CompanySettingsModel } from './company-settings.models';
@Injectable()
export class CompanySettingsRepository {
  private require(actor: Actor, permission: string) {
    if (actor.kind !== 'admin' || !actor.permissions.has(permission))
      throw new ForbiddenException('Settings permission is required.');
  }
  async get(actor: Actor) {
    this.require(actor, Permission.settingsRead);
    return CompanySettingsModel.findOne({ key: 'company' })
      .select('companyName address gstin updatedAt')
      .lean();
  }

  async getForOrder() {
    return CompanySettingsModel.findOne({ key: 'company' }).select('gstin').lean();
  }
  async put(actor: Actor, input: { companyName: string; address: string; gstin: string }) {
    this.require(actor, Permission.settingsManage);
    return CompanySettingsModel.findOneAndUpdate(
      { key: 'company' },
      { $set: { ...input, key: 'company', updatedBy: new Types.ObjectId(actor.userId) } },
      { upsert: true, new: true, runValidators: true },
    ).lean();
  }
}
