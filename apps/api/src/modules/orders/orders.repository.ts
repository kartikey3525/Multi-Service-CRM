import { ForbiddenException, Injectable } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { ClientSession } from 'mongoose';
import { Types } from 'mongoose';
import { scopeToActor, type Actor } from '../../common/actor';
import { OrderEventModel, OrderModel, type OrderRecord } from './models';

@Injectable()
export class OrdersRepository {
  async findIdempotent(actor: Actor, key: string) {
    this.requirePermission(actor, Permission.ordersCreate);
    return OrderModel.findOne(
      scopeToActor(actor, { idempotencyKey: key }, 'partnerId'),
    ).lean<OrderRecord>();
  }

  async createDraft(
    actor: Actor,
    input: Omit<OrderRecord, '_id' | 'createdAt' | 'updatedAt'>,
    session: ClientSession,
  ) {
    this.requirePermission(actor, Permission.ordersCreate);
    const partnerId = this.actorPartnerId(actor);
    if (!actor.partnerPath?.includes(String(partnerId)))
      throw new ForbiddenException('Order partner is outside the actor hierarchy.');
    const [order] = await OrderModel.create([{ ...input, partnerId }], { session });
    if (!order) throw new Error('Order draft insert returned no record.');
    return order.toObject() as OrderRecord;
  }

  async appendDraftCreatedEvent(actor: Actor, order: OrderRecord, session: ClientSession) {
    this.requirePermission(actor, Permission.ordersCreate);
    const partnerId = this.actorPartnerId(actor);
    if (String(order.partnerId) !== String(partnerId))
      throw new ForbiddenException('Order partner is outside the actor hierarchy.');
    const [event] = await OrderEventModel.create(
      [
        {
          orderId: order._id,
          partnerId: order.partnerId,
          event: 'draft_created',
          actorUserId: new Types.ObjectId(actor.userId),
          createdAt: new Date(),
        },
      ],
      { session },
    );
    if (!event) throw new Error('Order event insert returned no record.');
  }

  async findPartnerOrder(actor: Actor, orderId: string, session: ClientSession) {
    this.requirePermission(actor, Permission.ordersCreate);
    if (!Types.ObjectId.isValid(orderId)) return null;
    return OrderModel.findOne(
      scopeToActor(actor, { _id: new Types.ObjectId(orderId) }, 'partnerId'),
    )
      .session(session)
      .lean<OrderRecord>();
  }

  async findPartnerOrderForRead(actor: Actor, orderId: Types.ObjectId) {
    this.requirePermission(actor, Permission.ordersRead);
    return OrderModel.findOne(
      scopeToActor(actor, { _id: orderId }, 'partnerId'),
    ).lean<OrderRecord>();
  }

  async listEventsForPartnerOrder(actor: Actor, order: OrderRecord) {
    this.requirePermission(actor, Permission.ordersRead);
    return OrderEventModel.find(
      scopeToActor(actor, { orderId: order._id, partnerId: order.partnerId }, 'partnerId'),
    )
      .sort({ createdAt: 1, _id: 1 })
      .lean();
  }

  async cancelDraft(actor: Actor, orderId: Types.ObjectId, session: ClientSession) {
    this.requirePermission(actor, Permission.ordersCreate);
    return OrderModel.findOneAndUpdate(
      scopeToActor(actor, { _id: orderId, status: 'draft' }, 'partnerId'),
      { $set: { status: 'cancelled' } },
      { returnDocument: 'after', session },
    ).lean<OrderRecord>();
  }

  async appendDraftCancelledEvent(
    actor: Actor,
    order: OrderRecord,
    reason: string,
    session: ClientSession,
  ) {
    this.requirePermission(actor, Permission.ordersCreate);
    if (actor.kind !== 'partner' || !actor.partnerPath?.includes(String(order.partnerId)))
      throw new ForbiddenException('Order partner is outside the actor hierarchy.');
    const [event] = await OrderEventModel.create(
      [
        {
          orderId: order._id,
          partnerId: order.partnerId,
          event: 'draft_cancelled',
          actorUserId: new Types.ObjectId(actor.userId),
          createdAt: new Date(),
          reason,
        },
      ],
      { session },
    );
    if (!event) throw new Error('Order cancellation event insert returned no record.');
  }

  async listForPartner(actor: Actor, page: number, pageSize: number) {
    this.requirePermission(actor, Permission.ordersRead);
    const [items, total] = await Promise.all([
      OrderModel.find(scopeToActor(actor, {}, 'partnerId'))
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .lean<OrderRecord[]>(),
      OrderModel.countDocuments(scopeToActor(actor, {}, 'partnerId')),
    ]);
    return { items, total };
  }

  async listForAdmin(actor: Actor, page: number, pageSize: number) {
    this.requireAdminPermission(actor, Permission.ordersRead);
    const [items, total] = await Promise.all([
      OrderModel.find(scopeToActor(actor, {}, 'partnerId'))
        .select(
          '_id partnerId serviceId customer serviceSnapshot status totalPaise createdAt updatedAt',
        )
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .lean<OrderRecord[]>(),
      OrderModel.countDocuments(scopeToActor(actor, {}, 'partnerId')),
    ]);
    return { items, total };
  }

  async findAdminOrderForRead(actor: Actor, orderId: Types.ObjectId) {
    this.requireAdminPermission(actor, Permission.ordersRead);
    return OrderModel.findOne(
      scopeToActor(actor, { _id: orderId }, 'partnerId'),
    ).lean<OrderRecord>();
  }

  async listEventsForAdminOrder(actor: Actor, order: OrderRecord) {
    this.requireAdminPermission(actor, Permission.ordersRead);
    return OrderEventModel.find(
      scopeToActor(actor, { orderId: order._id, partnerId: order.partnerId }, 'partnerId'),
    )
      .sort({ createdAt: 1, _id: 1 })
      .lean();
  }

  private actorPartnerId(actor: Actor) {
    if (
      actor.kind !== 'partner' ||
      !actor.partnerId ||
      !actor.permissions.has(Permission.ordersCreate)
    )
      throw new ForbiddenException('Permission denied.');
    return new Types.ObjectId(actor.partnerId);
  }

  private requirePermission(actor: Actor, permission: string) {
    if (actor.kind !== 'partner' || !actor.permissions.has(permission))
      throw new ForbiddenException('Permission denied.');
  }

  private requireAdminPermission(actor: Actor, permission: string) {
    if (actor.kind !== 'admin' || !actor.permissions.has(permission))
      throw new ForbiddenException('Permission denied.');
  }
}
