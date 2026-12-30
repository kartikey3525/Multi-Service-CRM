import { RoleModel, UserModel } from '../identity/models';
import { OrderHoldModel } from './order-hold.models';
import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { ClientSession } from 'mongoose';
import { Types } from 'mongoose';
import { scopeToActor, type Actor } from '../../common/actor';
import { OrderEventModel, OrderModel, type OrderRecord } from './models';
import { OrderStatusLinkModel, type OrderStatusLinkRecord } from './status-link.models';
import { OrderDocumentModel, type OrderDocumentRecord } from './order-document.models';

@Injectable()
export class OrdersRepository {
  async findCompletionOrder(actor: Actor, orderId: Types.ObjectId, session: ClientSession) {
    this.requireAdminPermission(actor, Permission.ordersProcess);
    return OrderModel.findOne(
      scopeToActor(
        actor,
        { _id: orderId, assignedTo: new Types.ObjectId(actor.userId) },
        'partnerId',
      ),
    )
      .session(session)
      .lean<OrderRecord>();
  }

  async listCompletedOutputDocuments(actor: Actor, order: OrderRecord, session: ClientSession) {
    this.requireAdminPermission(actor, Permission.ordersProcess);
    return OrderDocumentModel.find(
      scopeToActor(
        actor,
        {
          orderId: order._id,
          partnerId: order.partnerId,
          visibility: 'private',
          status: 'completed',
        },
        'partnerId',
      ),
    )
      .session(session)
      .select('orderId partnerId contentType sizeBytes visibility status createdAt completedAt')
      .lean<OrderDocumentRecord[]>();
  }

  async attachOutputDocument(
    actor: Actor,
    orderId: Types.ObjectId,
    input: { fileKey: string; contentType: string; sizeBytes: number },
    session: ClientSession,
  ) {
    this.requireAdminPermission(actor, Permission.ordersProcess);
    const order = await OrderModel.findOne(
      scopeToActor(
        actor,
        { _id: orderId, assignedTo: new Types.ObjectId(actor.userId) },
        'partnerId',
      ),
    )
      .session(session)
      .lean<OrderRecord>();
    if (!order) return null;
    const [document] = await OrderDocumentModel.create(
      [
        {
          orderId,
          partnerId: order.partnerId,
          fileKey: input.fileKey,
          contentType: input.contentType,
          sizeBytes: input.sizeBytes,
          visibility: 'private',
          status: 'completed',
          createdBy: new Types.ObjectId(actor.userId),
          completedAt: new Date(),
        },
      ],
      { session },
    );
    return document?.toObject() as OrderDocumentRecord | undefined;
  }

  async attachPartnerDocument(
    actor: Actor,
    orderId: Types.ObjectId,
    input: { fileKey: string; contentType: string; sizeBytes: number },
    session: ClientSession,
  ) {
    if (actor.kind !== 'partner' || !actor.permissions.has(Permission.ordersCreate))
      throw new ForbiddenException('Order document access is not permitted.');
    const order = await OrderModel.findOne(
      scopeToActor(actor, { _id: orderId, partnerId: this.actorPartnerId(actor) }, 'partnerId'),
    )
      .session(session)
      .lean<OrderRecord>();
    if (!order) return null;
    const [document] = await OrderDocumentModel.create(
      [
        {
          orderId,
          partnerId: order.partnerId,
          ...input,
          visibility: 'private',
          status: 'attached',
          createdBy: new Types.ObjectId(actor.userId),
        },
      ],
      { session },
    );
    return document?.toObject() as OrderDocumentRecord | undefined;
  }

  async listOrderDocuments(actor: Actor, order: OrderRecord, session: ClientSession) {
    if (actor.kind === 'partner' && !actor.permissions.has(Permission.ordersRead))
      throw new ForbiddenException('Order document access is not permitted.');
    if (actor.kind === 'admin' && !actor.permissions.has(Permission.ordersRead))
      throw new ForbiddenException('Order document access is not permitted.');
    return OrderDocumentModel.find(
      scopeToActor(
        actor,
        { orderId: order._id, partnerId: order.partnerId, visibility: 'private' },
        'partnerId',
      ),
    )
      .session(session)
      .select('orderId partnerId contentType sizeBytes visibility status createdAt completedAt')
      .lean<OrderDocumentRecord[]>();
  }

  async markCompleted(actor: Actor, order: OrderRecord, session: ClientSession) {
    this.requireAdminPermission(actor, Permission.ordersProcess);
    const now = new Date();
    const updated = await OrderModel.findOneAndUpdate(
      scopeToActor(
        actor,
        {
          _id: order._id,
          partnerId: order.partnerId,
          assignedTo: new Types.ObjectId(actor.userId),
          status: 'in_process',
        },
        'partnerId',
      ),
      { $set: { status: 'completed', completedAt: now } },
      { returnDocument: 'after', session },
    ).lean<OrderRecord>();
    if (updated) return updated;
    return OrderModel.findOne(
      scopeToActor(actor, { _id: order._id, status: 'completed' }, 'partnerId'),
    )
      .session(session)
      .lean<OrderRecord>();
  }

  async appendCompletionEvent(actor: Actor, order: OrderRecord, session: ClientSession) {
    this.requireAdminPermission(actor, Permission.ordersProcess);
    const event = await OrderEventModel.findOne({ orderId: order._id, event: 'order_completed' })
      .session(session)
      .lean();
    if (event) return event;
    const [created] = await OrderEventModel.create(
      [
        {
          orderId: order._id,
          partnerId: order.partnerId,
          event: 'order_completed',
          actorUserId: new Types.ObjectId(actor.userId),
          createdAt: new Date(),
        },
      ],
      { session },
    );
    return created?.toObject();
  }

  async findActiveHold(actor: Actor, order: OrderRecord, session: ClientSession) {
    this.requireAdminPermission(actor, Permission.ordersProcess);
    return OrderHoldModel.findOne(
      scopeToActor(
        actor,
        { orderId: order._id, partnerId: order.partnerId, status: 'active' },
        'partnerId',
      ),
    )
      .session(session)
      .lean();
  }

  async settleHold(actor: Actor, order: OrderRecord, session: ClientSession) {
    this.requireAdminPermission(actor, Permission.ordersProcess);
    return OrderHoldModel.findOneAndUpdate(
      scopeToActor(
        actor,
        { orderId: order._id, partnerId: order.partnerId, status: 'active' },
        'partnerId',
      ),
      { $set: { status: 'settled', settledAt: new Date() } },
      { returnDocument: 'after', session },
    ).lean();
  }

  async releaseHold(
    actor: Actor,
    order: OrderRecord,
    hold: {
      _id: Types.ObjectId;
      walletId: Types.ObjectId;
      partnerId: Types.ObjectId;
      amountPaise: number;
    },
    session: ClientSession,
  ) {
    this.requireAdminPermission(actor, Permission.ordersProcess);
    return OrderHoldModel.findOneAndUpdate(
      scopeToActor(
        actor,
        {
          _id: hold._id,
          orderId: order._id,
          partnerId: order.partnerId,
          walletId: hold.walletId,
          amountPaise: hold.amountPaise,
          status: 'active',
        },
        'partnerId',
      ),
      { $set: { status: 'released', settledAt: new Date() } },
      { returnDocument: 'after', session },
    ).lean();
  }

  async rejectOrder(actor: Actor, order: OrderRecord, reason: string, session: ClientSession) {
    this.requireAdminPermission(actor, Permission.ordersProcess);
    const processorId = new Types.ObjectId(actor.userId);
    if (order.status === 'rejected') return order;
    if (!['submitted', 'assigned', 'in_process'].includes(order.status))
      throw new ConflictException(
        'Only submitted, assigned, or in-process orders can be rejected.',
      );
    if (!order.assignedTo || !order.assignedTo.equals(processorId)) return null;
    const updated = await OrderModel.findOneAndUpdate(
      scopeToActor(
        actor,
        {
          _id: order._id,
          partnerId: order.partnerId,
          assignedTo: processorId,
          status: { $in: ['submitted', 'assigned', 'in_process'] },
        },
        'partnerId',
      ),
      { $set: { status: 'rejected', rejectionReason: reason, rejectedAt: new Date() } },
      { returnDocument: 'after', session, runValidators: true },
    ).lean<OrderRecord>();
    if (!updated) return null;
    await OrderEventModel.create(
      [
        {
          orderId: order._id,
          partnerId: order.partnerId,
          event: 'order_rejected',
          actorUserId: processorId,
          reason,
          createdAt: new Date(),
        },
      ],
      { session },
    );
    return updated;
  }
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

  async submitDraft(
    actor: Actor,
    order: OrderRecord,
    walletId: Types.ObjectId,
    amountPaise: number,
    taxSnapshot: {
      taxablePaise: number;
      gstRateBp: number;
      taxPaise: number;
      cgstPaise: number;
      sgstPaise: number;
      igstPaise: number;
      supplierStateCode: string;
      recipientStateCode: string;
      taxType: 'intra_state' | 'inter_state';
    },
    pricingRevision: number,
    session: ClientSession,
  ) {
    const partnerId = this.actorPartnerId(actor);
    if (!partnerId.equals(order.partnerId)) throw new ForbiddenException();
    const updated = await OrderModel.findOneAndUpdate(
      scopeToActor(actor, { _id: order._id, partnerId, status: 'draft' }, 'partnerId'),
      {
        $set: {
          status: 'submitted',
          totalPaise: amountPaise,
          ...taxSnapshot,
          pricingRevision,
          approvedAt: new Date(),
        },
      },
      { returnDocument: 'after', session, runValidators: true },
    ).lean<OrderRecord>();
    if (!updated) throw new ConflictException('Order is no longer an open draft.');

    await OrderHoldModel.create(
      [
        {
          orderId: order._id,
          walletId,
          partnerId,
          amountPaise,
          pricingRevision,
          status: 'active',
        },
      ],
      { session },
    );
    await OrderEventModel.create(
      [
        {
          orderId: order._id,
          partnerId,
          event: 'draft_submitted',
          actorUserId: new Types.ObjectId(actor.userId),
          reason: 'Approved order price reserved',
        },
      ],
      { session },
    );
    return updated;
  }

  async startOrder(actor: Actor, orderId: Types.ObjectId, session: ClientSession) {
    this.requireAdminPermission(actor, Permission.ordersProcess);
    const processorId = new Types.ObjectId(actor.userId);
    const ownership = { _id: orderId, assignedTo: processorId };
    const order = await OrderModel.findOne(scopeToActor(actor, ownership, 'partnerId'))
      .session(session)
      .lean<OrderRecord>();
    if (!order) return null;
    if (order.status === 'in_process') return order;
    if (order.status !== 'assigned')
      throw new ConflictException('Only assigned orders can be started.');
    const updated = await OrderModel.findOneAndUpdate(
      scopeToActor(
        actor,
        { ...ownership, partnerId: order.partnerId, status: 'assigned' },
        'partnerId',
      ),
      { $set: { status: 'in_process' } },
      { returnDocument: 'after', session },
    ).lean<OrderRecord>();
    if (!updated) throw new ConflictException('Order is no longer assigned.');
    await OrderEventModel.create(
      [
        {
          orderId,
          partnerId: order.partnerId,
          event: 'order_started',
          actorUserId: processorId,
          createdAt: new Date(),
        },
      ],
      { session },
    );
    return updated;
  }

  async queryOrder(
    actor: Actor,
    orderId: Types.ObjectId,
    reason: string,
    dueAt: Date,
    session: ClientSession,
  ) {
    this.requireAdminPermission(actor, Permission.ordersProcess);
    const processorId = new Types.ObjectId(actor.userId);
    const ownership = { _id: orderId, assignedTo: processorId };
    const order = await OrderModel.findOne(scopeToActor(actor, ownership, 'partnerId'))
      .session(session)
      .lean<OrderRecord>();
    if (!order) return null;
    if (order.status === 'query') return order;
    if (order.status !== 'in_process')
      throw new ConflictException('Only in-process orders can move to query.');
    const now = new Date();
    const updated = await OrderModel.findOneAndUpdate(
      scopeToActor(
        actor,
        { ...ownership, partnerId: order.partnerId, status: 'in_process' },
        'partnerId',
      ),
      {
        $set: {
          status: 'query',
          queryAt: now,
          queryDueAt: dueAt,
          queryReason: reason,
          slaPausedAt: now,
        },
      },
      { returnDocument: 'after', session, runValidators: true },
    ).lean<OrderRecord>();
    if (!updated) throw new ConflictException('Order is no longer in process.');
    await OrderEventModel.create(
      [
        {
          orderId,
          partnerId: order.partnerId,
          event: 'order_query',
          actorUserId: processorId,
          reason,
          createdAt: now,
        },
      ],
      { session },
    );
    return updated;
  }

  async resumeOrder(actor: Actor, orderId: Types.ObjectId, reason: string, session: ClientSession) {
    this.requirePermission(actor, Permission.ordersCreate);
    const order = await OrderModel.findOne(scopeToActor(actor, { _id: orderId }, 'partnerId'))
      .session(session)
      .lean<OrderRecord>();
    if (!order) return null;
    if (order.status === 'in_process') {
      const resumed = await OrderEventModel.findOne(
        scopeToActor(actor, { orderId, event: 'order_resumed' }, 'partnerId'),
      )
        .sort({ createdAt: -1 })
        .session(session)
        .lean();
      if (resumed) return order;
      throw new ConflictException('Only queried orders can be resumed.');
    }
    if (order.status !== 'query')
      throw new ConflictException('Only queried orders can be resumed.');
    const now = new Date();
    const updated = await OrderModel.findOneAndUpdate(
      scopeToActor(
        actor,
        { _id: orderId, partnerId: order.partnerId, status: 'query' },
        'partnerId',
      ),
      { $set: { status: 'in_process', slaResumedAt: now } },
      { returnDocument: 'after', session, runValidators: true },
    ).lean<OrderRecord>();
    if (!updated) {
      const latest = await OrderModel.findOne(scopeToActor(actor, { _id: orderId }, 'partnerId'))
        .session(session)
        .lean<OrderRecord>();
      if (latest?.status === 'in_process') {
        const resumed = await OrderEventModel.findOne(
          scopeToActor(actor, { orderId, event: 'order_resumed' }, 'partnerId'),
        )
          .sort({ createdAt: -1 })
          .session(session)
          .lean();
        if (resumed) return latest;
      }
      throw new ConflictException('Order is no longer queried.');
    }
    await OrderEventModel.create(
      [
        {
          orderId,
          partnerId: order.partnerId,
          event: 'order_resumed',
          actorUserId: new Types.ObjectId(actor.userId),
          reason,
          createdAt: now,
        },
      ],
      { session },
    );
    return updated;
  }

  async assignOrder(
    actor: Actor,
    orderId: Types.ObjectId,
    processorId: Types.ObjectId,
    reason: string,
    session: ClientSession,
  ) {
    this.requireAdminPermission(actor, Permission.ordersProcess);
    const order = await OrderModel.findOne(scopeToActor(actor, { _id: orderId }, 'partnerId'))
      .session(session)
      .lean<OrderRecord>();
    if (!order) return null;
    if (order.status === 'assigned' && order.assignedTo?.equals(processorId)) return order;
    if (order.status !== 'submitted')
      throw new ConflictException('Only submitted orders can be assigned.');
    const processor = await UserModel.findOne({ _id: processorId, kind: 'admin', status: 'active' })
      .select('roleIds')
      .session(session)
      .lean();
    const eligible =
      processor &&
      (await RoleModel.exists({
        _id: { $in: processor.roleIds },
        kind: 'admin',
        permissions: Permission.ordersProcess,
      }).session(session));
    if (!eligible)
      throw new ConflictException(
        'Select an active administrator with order processing permission.',
      );

    const now = new Date();
    const updated = await OrderModel.findOneAndUpdate(
      scopeToActor(
        actor,
        { _id: orderId, partnerId: order.partnerId, status: 'submitted' },
        'partnerId',
      ),
      { $set: { status: 'assigned', assignedTo: processorId, slaStartedAt: now } },
      { returnDocument: 'after', session },
    ).lean<OrderRecord>();
    if (!updated) throw new ConflictException('Order is no longer submitted.');
    await OrderEventModel.create(
      [
        {
          orderId,
          partnerId: order.partnerId,
          event: 'order_assigned',
          actorUserId: new Types.ObjectId(actor.userId),
          reason,
          createdAt: now,
        },
      ],
      { session },
    );
    return updated;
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

  async revokeActiveStatusLinks(
    actor: Actor,
    order: OrderRecord,
    at: Date,
    session: ClientSession,
  ) {
    this.requirePermission(actor, Permission.ordersCreate);
    return OrderStatusLinkModel.updateMany(
      scopeToActor(
        actor,
        { orderId: order._id, partnerId: order.partnerId, revokedAt: null },
        'partnerId',
      ),
      { $set: { revokedAt: at } },
      { session },
    );
  }

  async createStatusLink(
    actor: Actor,
    order: OrderRecord,
    tokenHash: string,
    expiresAt: Date,
    session: ClientSession,
  ) {
    this.requirePermission(actor, Permission.ordersCreate);
    const partnerId = this.actorPartnerId(actor);
    if (String(order.partnerId) !== String(partnerId))
      throw new ForbiddenException('Order partner is outside the actor hierarchy.');
    const [link] = await OrderStatusLinkModel.create(
      [
        {
          partnerId,
          orderId: order._id,
          tokenHash,
          expiresAt,
          revokedAt: null,
          createdBy: new Types.ObjectId(actor.userId),
          createdAt: new Date(),
        },
      ],
      { session },
    );
    if (!link) throw new Error('Order status link insert returned no record.');
    return link.toObject() as OrderStatusLinkRecord;
  }

  async appendStatusLinkIssuedEvent(actor: Actor, order: OrderRecord, session: ClientSession) {
    this.requirePermission(actor, Permission.ordersCreate);
    if (actor.kind !== 'partner' || !actor.partnerPath?.includes(String(order.partnerId)))
      throw new ForbiddenException('Order partner is outside the actor hierarchy.');
    const [event] = await OrderEventModel.create(
      [
        {
          orderId: order._id,
          partnerId: order.partnerId,
          event: 'status_link_issued',
          actorUserId: new Types.ObjectId(actor.userId),
          createdAt: new Date(),
        },
      ],
      { session },
    );
    if (!event) throw new Error('Order status link event insert returned no record.');
  }

  /** Token-hash lookup is the explicit bearer-capability authorization boundary. */
  async findStatusLinkByTokenHash(tokenHash: string, now: Date) {
    return OrderStatusLinkModel.findOne({
      tokenHash,
      revokedAt: null,
      expiresAt: { $gt: now },
    }).lean<OrderStatusLinkRecord>();
  }

  /** Once a capability is resolved, order reads return to the partner scope guard. */
  async findOrderForStatusLink(link: OrderStatusLinkRecord) {
    const actor = statusCapabilityActor(link);
    return OrderModel.findOne(
      scopeToActor(actor, { _id: link.orderId, partnerId: link.partnerId }, 'partnerId'),
    ).lean<OrderRecord>();
  }

  async listEventsForStatusLink(link: OrderStatusLinkRecord) {
    const actor = statusCapabilityActor(link);
    return OrderEventModel.find(
      scopeToActor(actor, { orderId: link.orderId, partnerId: link.partnerId }, 'partnerId'),
    )
      .sort({ createdAt: 1, _id: 1 })
      .lean();
  }

  async listForPartner(
    actor: Actor,
    page: number,
    pageSize: number,
    status?: OrderRecord['status'],
  ) {
    this.requirePermission(actor, Permission.ordersRead);
    const filter = status ? { status } : {};
    const [items, total] = await Promise.all([
      OrderModel.find(scopeToActor(actor, filter, 'partnerId'))
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .lean<OrderRecord[]>(),
      OrderModel.countDocuments(scopeToActor(actor, filter, 'partnerId')),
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

function statusCapabilityActor(link: OrderStatusLinkRecord): Actor {
  const partnerId = String(link.partnerId);
  return {
    userId: 'status-link-capability',
    kind: 'partner',
    roleKeys: [],
    permissions: new Set([Permission.ordersRead]),
    partnerId,
    partnerPath: [partnerId],
  };
}
