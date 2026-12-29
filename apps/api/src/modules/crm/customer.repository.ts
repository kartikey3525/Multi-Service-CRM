import { ForbiddenException, Injectable } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import { Types } from 'mongoose';
import { scopeToActor, type Actor } from '../../common/actor';
import { OrderModel } from '../orders/models';
import {
  CustomerBusinessModel,
  CustomerModel,
  CustomerNoteModel,
  type CustomerRecord,
} from './customer.models';
import type { CustomerCsvRow } from './customer.csv';

@Injectable()
export class CustomerRepository {
  private require(actor: Actor, permission: string) {
    if (actor.kind !== 'partner' || !actor.permissions.has(permission))
      throw new ForbiddenException('Customer permission is required.');
  }

  list(actor: Actor) {
    this.require(actor, Permission.customersRead);
    return CustomerModel.find(scopeToActor(actor, {}, 'partnerId'))
      .sort({ createdAt: -1, _id: -1 })
      .lean();
  }

  async importRows(actor: Actor, rows: CustomerCsvRow[]) {
    this.require(actor, Permission.customersManage);
    if (!actor.partnerId) throw new ForbiddenException('Partner membership is missing.');
    const existing = await CustomerModel.find(
      scopeToActor(actor, { mobile: { $in: rows.map((row) => row.mobile) } }, 'partnerId'),
    )
      .select('mobile')
      .lean();
    const seen = new Set(existing.map((row) => row.mobile));
    const imported: CustomerRecord[] = [];
    const skipped: Array<{ row: number; mobile: string; reason: string }> = [];
    for (const [index, row] of rows.entries()) {
      if (seen.has(row.mobile)) {
        skipped.push({ row: index + 2, mobile: row.mobile, reason: 'Duplicate mobile number.' });
        continue;
      }
      const [created] = await CustomerModel.create([
        { ...row, partnerId: new Types.ObjectId(actor.partnerId) },
      ]);
      if (!created) throw new Error('Customer import failed.');
      imported.push(created.toObject());
      seen.add(row.mobile);
    }
    return { imported, skipped };
  }

  async find(actor: Actor, customerId: string) {
    this.require(actor, Permission.customersRead);
    if (!Types.ObjectId.isValid(customerId)) return null;
    return CustomerModel.findOne(scopeToActor(actor, { _id: customerId }, 'partnerId')).lean();
  }

  async create(
    actor: Actor,
    input: { fullName: string; mobile: string; email?: string; consent: boolean },
  ) {
    this.require(actor, Permission.customersManage);
    if (!actor.partnerId) throw new ForbiddenException('Partner membership is missing.');
    const [created] = await CustomerModel.create([
      { ...input, partnerId: new Types.ObjectId(actor.partnerId) },
    ]);
    if (!created) throw new Error('Customer creation failed.');
    return created.toObject();
  }

  async addBusiness(actor: Actor, customerId: string, input: { legalName: string; gstin: string }) {
    this.require(actor, Permission.customersManage);
    const customer = await this.find(actor, customerId);
    if (!customer) return null;
    const [created] = await CustomerBusinessModel.create([
      { ...input, customerId: customer._id, partnerId: customer.partnerId },
    ]);
    if (!created) throw new Error('Business creation failed.');
    return created.toObject();
  }

  async addNote(actor: Actor, customerId: string, input: { body: string }) {
    this.require(actor, Permission.customersManage);
    const customer = await this.find(actor, customerId);
    if (!customer) return null;
    const [created] = await CustomerNoteModel.create([
      {
        ...input,
        customerId: customer._id,
        partnerId: customer.partnerId,
        authorUserId: new Types.ObjectId(actor.userId),
      },
    ]);
    if (!created) throw new Error('Note creation failed.');
    return created.toObject();
  }

  async detail(actor: Actor, customerId: string) {
    const customer = await this.find(actor, customerId);
    if (!customer) return null;
    const [businesses, notes, orders] = await Promise.all([
      CustomerBusinessModel.find(scopeToActor(actor, { customerId: customer._id }, 'partnerId'))
        .sort({ createdAt: 1 })
        .lean(),
      CustomerNoteModel.find(scopeToActor(actor, { customerId: customer._id }, 'partnerId'))
        .sort({ createdAt: -1, _id: -1 })
        .lean(),
      OrderModel.find(scopeToActor(actor, { customerId: customer._id }, 'partnerId'))
        .sort({ createdAt: -1, _id: -1 })
        .select('_id serviceSnapshot status totalPaise createdAt')
        .lean(),
    ]);
    return { customer, businesses, notes, serviceHistory: orders };
  }
}
