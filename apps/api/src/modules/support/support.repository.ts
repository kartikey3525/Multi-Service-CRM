import { ForbiddenException, Injectable } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import { Types, type ClientSession } from 'mongoose';
import { scopeToActor, type Actor } from '../../common/actor';
import { TicketModel } from './support.models';

@Injectable()
export class SupportRepository {
  private require(actor: Actor, permission: string) {
    if (actor.kind !== 'partner' || !actor.partnerId || !actor.permissions.has(permission))
      throw new ForbiddenException('Ticket permission is required.');
  }
  async create(actor: Actor, input: Record<string, unknown>, session: ClientSession) {
    this.require(actor, Permission.ticketsManage);
    const [ticket] = await TicketModel.create([input], { session });
    if (!ticket) throw new Error('Ticket was not persisted.');
    return ticket.toObject();
  }
  async list(actor: Actor, page: number, pageSize: number) {
    this.require(actor, Permission.ticketsRead);
    const filter = scopeToActor(actor, {}, 'partnerId');
    const [items, total] = await Promise.all([
      TicketModel.find(filter as never)
        .sort({ createdAt: -1, _id: 1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .lean(),
      TicketModel.countDocuments(filter as never),
    ]);
    return { items, total, page, pageSize };
  }
  async find(actor: Actor, id: string) {
    this.require(actor, Permission.ticketsRead);
    if (!Types.ObjectId.isValid(id)) return null;
    return TicketModel.findOne(
      scopeToActor(actor, { _id: new Types.ObjectId(id) }, 'partnerId') as never,
    ).lean();
  }
}
