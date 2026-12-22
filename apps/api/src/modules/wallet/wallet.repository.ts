import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import { Types, type ClientSession } from 'mongoose';
import { scopeToActor, type Actor } from '../../common/actor';
import { AuditModel } from '../identity/models';
import { TopupModel, WalletModel, type TopupRecord } from './models';
import type { WalletAdjustmentDirection } from './wallet-adjustment.models';

const maxSafePaise = Number.MAX_SAFE_INTEGER;

function requireFinanceAdmin(actor: Actor) {
  requirePermission(actor, Permission.walletTopupApprove);
  if (actor.kind !== 'admin')
    throw new ForbiddenException('Finance administrator access is required.');
}

function requirePermission(actor: Actor, permission: string) {
  if (!actor.permissions.has(permission))
    throw new ForbiddenException('Wallet access is not permitted.');
}

function requireAdjustmentAdmin(actor: Actor) {
  requirePermission(actor, Permission.walletAdjust);
  if (actor.kind !== 'admin')
    throw new ForbiddenException('Finance administrator access is required.');
}

function SCOPE_BYPASS(actor: Actor, permission: string, filter: Record<string, unknown>) {
  if (actor.kind !== 'admin' || !actor.permissions.has(Permission.paymentsRecord))
    throw new ForbiddenException('Payment recording permission is required to provision a wallet.');
  if (permission !== Permission.paymentsRecord)
    throw new ForbiddenException('Wallet provisioning requires payments.record.');
  return filter;
}

@Injectable()
export class WalletRepository {
  async settleOrderHold(
    actor: Actor,
    partnerId: Types.ObjectId,
    walletId: Types.ObjectId,
    amountPaise: number,
    session: ClientSession,
  ) {
    requirePermission(actor, Permission.ordersProcess);
    if (actor.kind !== 'admin') throw new ForbiddenException('Order processor access is required.');
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0)
      throw new ConflictException('The settlement amount is invalid.');
    const wallet = await WalletModel.findOneAndUpdate(
      scopeToActor(
        actor,
        {
          _id: walletId,
          partnerId,
          status: 'active',
          $expr: {
            $and: [{ $gte: ['$heldPaise', amountPaise] }, { $gte: ['$balancePaise', amountPaise] }],
          },
        },
        'partnerId',
      ),
      { $inc: { heldPaise: -amountPaise, balancePaise: -amountPaise } },
      { returnDocument: 'after', session },
    ).lean();
    if (!wallet) throw new ConflictException('Wallet hold is unavailable for settlement.');
    return wallet;
  }

  async releaseOrderHold(
    actor: Actor,
    partnerId: Types.ObjectId,
    walletId: Types.ObjectId,
    amountPaise: number,
    session: ClientSession,
  ) {
    requirePermission(actor, Permission.ordersProcess);
    if (actor.kind !== 'admin') throw new ForbiddenException('Order processor access is required.');
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0)
      throw new ConflictException('The release amount is invalid.');
    const wallet = await WalletModel.findOneAndUpdate(
      scopeToActor(
        actor,
        {
          _id: walletId,
          partnerId,
          status: 'active',
          heldPaise: { $gte: amountPaise },
        },
        'partnerId',
      ),
      { $inc: { heldPaise: -amountPaise } },
      { returnDocument: 'after', session },
    ).lean();
    if (!wallet)
      throw new ConflictException({
        code: 'ORDER_HOLD_MISMATCH',
        message: 'Order hold does not match wallet.',
      });
    return wallet;
  }

  async creditCommission(
    actor: Actor,
    partnerId: Types.ObjectId,
    walletId: Types.ObjectId,
    amountPaise: number,
    session: ClientSession,
  ) {
    requirePermission(actor, Permission.ordersProcess);
    if (actor.kind !== 'admin')
      throw new ForbiddenException('Order processing access is required.');
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) return null;
    return WalletModel.findOneAndUpdate(
      scopeToActor(
        actor,
        {
          _id: walletId,
          partnerId,
          status: 'active',
          balancePaise: { $lte: maxSafePaise - amountPaise },
        },
        'partnerId',
      ),
      { $inc: { balancePaise: amountPaise } },
      { returnDocument: 'after', runValidators: true, session },
    ).lean();
  }

  async debitForPayout(
    actor: Actor,
    partnerId: Types.ObjectId,
    walletId: Types.ObjectId,
    amountPaise: number,
    session: ClientSession,
  ) {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.payoutsManage))
      throw new ForbiddenException('Payout management permission is required.');
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0)
      throw new ConflictException('Payout amount must be positive integer paise.');
    const wallet = await WalletModel.findOneAndUpdate(
      scopeToActor(
        actor,
        {
          _id: walletId,
          partnerId,
          status: 'active',
          $expr: { $gte: [{ $subtract: ['$balancePaise', '$heldPaise'] }, amountPaise] },
        },
        'partnerId',
      ),
      { $inc: { balancePaise: -amountPaise } },
      { returnDocument: 'after', session },
    ).lean();
    if (!wallet) throw new ConflictException('Payout exceeds available wallet balance.');
    return wallet;
  }

  async findActiveWalletForPayout(actor: Actor, partnerId: Types.ObjectId, session: ClientSession) {
    if (actor.kind !== 'admin' || !actor.permissions.has(Permission.payoutsManage))
      throw new ForbiddenException('Payout management permission is required.');
    const wallet = await WalletModel.findOne(
      scopeToActor(actor, { partnerId, status: 'active' }, 'partnerId'),
    )
      .session(session)
      .lean();
    if (!wallet) throw new NotFoundException('Active partner wallet not found.');
    return wallet;
  }

  async findCommissionWallet(actor: Actor, partnerId: Types.ObjectId, session: ClientSession) {
    requirePermission(actor, Permission.ordersProcess);
    if (actor.kind !== 'admin')
      throw new ForbiddenException('Order processing access is required.');
    return WalletModel.findOne(scopeToActor(actor, { partnerId, status: 'active' }, 'partnerId'))
      .session(session)
      .lean();
  }
  async reserveForOrder(
    actor: Actor,
    partnerId: Types.ObjectId,
    amountPaise: number,
    session: ClientSession,
  ) {
    requirePermission(actor, Permission.ordersCreate);
    if (
      actor.kind !== 'partner' ||
      actor.partnerStatus !== 'active' ||
      actor.partnerId !== String(partnerId)
    )
      throw new ForbiddenException('Order wallet access is not permitted.');
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0)
      throw new ConflictException('The hold amount is invalid.');
    return WalletModel.findOneAndUpdate(
      scopeToActor(
        actor,
        {
          partnerId,
          status: 'active',
          currency: 'INR',
          $expr: { $gte: [{ $subtract: ['$balancePaise', '$heldPaise'] }, amountPaise] },
        },
        'partnerId',
      ),
      { $inc: { heldPaise: amountPaise } },
      { returnDocument: 'after', session },
    ).lean();
  }

  async findForActor(actor: Actor, partnerId: string) {
    requirePermission(actor, Permission.walletRead);
    return WalletModel.findOne(scopeToActor(actor, { partnerId }, 'partnerId')).lean();
  }

  async findWalletForTopupRequest(actor: Actor) {
    requirePermission(actor, Permission.walletTopupRequest);
    if (actor.kind !== 'partner' || !actor.partnerId)
      throw new ForbiddenException('An active partner membership is required.');
    return WalletModel.findOne(
      scopeToActor(actor, { partnerId: new Types.ObjectId(actor.partnerId) }, 'partnerId'),
    ).lean();
  }

  async createTopupRequest(
    actor: Actor,
    input: Omit<TopupRecord, 'partnerId' | 'status' | 'createdAt' | 'updatedAt'>,
    session: ClientSession,
  ) {
    requirePermission(actor, Permission.walletTopupRequest);
    if (actor.kind !== 'partner' || !actor.partnerId)
      throw new ForbiddenException('An active partner membership is required.');
    const [topup] = await TopupModel.create(
      [
        {
          ...input,
          partnerId: new Types.ObjectId(actor.partnerId),
          requestedByUserId: new Types.ObjectId(actor.userId),
          status: 'pending',
        },
      ],
      { session },
    );
    if (!topup) throw new Error('Top-up request was not persisted.');
    return topup;
  }

  async listTopupRequests(actor: Actor) {
    requirePermission(actor, Permission.walletRead);
    if (actor.kind !== 'partner' || !actor.partnerId)
      throw new ForbiddenException('An active partner membership is required.');
    return TopupModel.find(
      scopeToActor(actor, { partnerId: new Types.ObjectId(actor.partnerId) }, 'partnerId'),
    )
      .select('-proofFileKey')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
  }

  async listTopupsForFinance(
    actor: Actor,
    page: number,
    pageSize: number,
    status: 'all' | 'pending' | 'approved' | 'rejected',
  ) {
    requireFinanceAdmin(actor);
    const statusFilter = status === 'all' ? {} : { status };
    const [items, total] = await Promise.all([
      TopupModel.find(scopeToActor(actor, statusFilter, 'partnerId'))
        .select(
          '_id partnerId walletId amountPaise paymentDate reference status rejectionReason proofContentType proofSizeBytes requestedByUserId approvedByUserId approvedAt createdAt',
        )
        .sort({ createdAt: 1, _id: 1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .lean(),
      TopupModel.countDocuments(scopeToActor(actor, statusFilter, 'partnerId')),
    ]);
    return { items, total };
  }

  async findTopupDetailsForFinance(actor: Actor, id: Types.ObjectId) {
    requireFinanceAdmin(actor);
    const topup = await TopupModel.findOne(scopeToActor(actor, { _id: id }, 'partnerId'))
      .select('-proofFileKey')
      .lean();
    if (!topup) throw new NotFoundException('Top-up request not found.');
    const history = await AuditModel.find({ entity: 'wallet_topup', entityId: String(id) })
      .select('action actorUserId createdAt before after')
      .sort({ createdAt: 1, _id: 1 })
      .lean();
    return { topup, history };
  }

  async findWalletAfterApproval(
    actor: Actor,
    walletId: Types.ObjectId,
    partnerId: Types.ObjectId,
    session: ClientSession,
  ) {
    requireFinanceAdmin(actor);
    return WalletModel.findOne(scopeToActor(actor, { _id: walletId, partnerId }, 'partnerId'))
      .session(session)
      .lean();
  }

  async findWalletAfterAdjustment(
    actor: Actor,
    walletId: Types.ObjectId,
    partnerId: Types.ObjectId,
    session: ClientSession,
  ) {
    requireAdjustmentAdmin(actor);
    return WalletModel.findOne(scopeToActor(actor, { _id: walletId, partnerId }, 'partnerId'))
      .session(session)
      .lean();
  }

  async findTopupForApproval(actor: Actor, id: Types.ObjectId, session: ClientSession) {
    requireFinanceAdmin(actor);
    return TopupModel.findOne(scopeToActor(actor, { _id: id }, 'partnerId'))
      .session(session)
      .lean();
  }

  async approvePendingTopup(actor: Actor, id: Types.ObjectId, session: ClientSession) {
    requireFinanceAdmin(actor);
    return TopupModel.findOneAndUpdate(
      scopeToActor(actor, { _id: id, status: 'pending' }, 'partnerId'),
      {
        $set: {
          status: 'approved',
          approvedByUserId: new Types.ObjectId(actor.userId),
          approvedAt: new Date(),
        },
      },
      { returnDocument: 'after', runValidators: true, session },
    ).lean();
  }

  async creditWalletForTopup(
    actor: Actor,
    input: {
      walletId: Types.ObjectId;
      partnerId: Types.ObjectId;
      amountPaise: number;
    },
    session: ClientSession,
  ) {
    requireFinanceAdmin(actor);
    if (!Number.isSafeInteger(input.amountPaise) || input.amountPaise <= 0)
      throw new ConflictException('Top-up amount must be positive integer paise.');
    const wallet = await WalletModel.findOneAndUpdate(
      scopeToActor(
        actor,
        {
          _id: input.walletId,
          partnerId: input.partnerId,
          status: 'active',
          balancePaise: { $lte: maxSafePaise - input.amountPaise },
        },
        'partnerId',
      ),
      { $inc: { balancePaise: input.amountPaise } },
      { returnDocument: 'after', runValidators: true, session },
    ).lean();
    if (!wallet)
      throw new ConflictException('Wallet is unavailable or the credited balance would overflow.');
    return wallet;
  }

  async findTopupProofForFinance(actor: Actor, id: Types.ObjectId) {
    requirePermission(actor, Permission.walletTopupApprove);
    if (actor.kind !== 'admin')
      throw new ForbiddenException('Finance administrator access is required.');
    return TopupModel.findOne(scopeToActor(actor, { _id: id }, 'partnerId'))
      .select('+proofFileKey')
      .lean();
  }

  async findTopupForRejection(actor: Actor, id: Types.ObjectId, session: ClientSession) {
    requirePermission(actor, Permission.walletTopupApprove);
    if (actor.kind !== 'admin')
      throw new ForbiddenException('Finance administrator access is required.');
    return TopupModel.findOne(scopeToActor(actor, { _id: id }, 'partnerId'))
      .session(session)
      .lean();
  }

  async rejectPendingTopup(
    actor: Actor,
    id: Types.ObjectId,
    reason: string,
    session: ClientSession,
  ) {
    requirePermission(actor, Permission.walletTopupApprove);
    if (actor.kind !== 'admin')
      throw new ForbiddenException('Finance administrator access is required.');
    const rejected = await TopupModel.findOneAndUpdate(
      scopeToActor(actor, { _id: id, status: 'pending' }, 'partnerId'),
      { $set: { status: 'rejected', rejectionReason: reason } },
      { returnDocument: 'after', runValidators: true, session },
    ).lean();
    if (!rejected)
      throw new ConflictException('Only pending top-up requests can be rejected once.');
    return rejected;
  }

  async ensureForActivatedPartner(actor: Actor, partnerId: Types.ObjectId, session: ClientSession) {
    return WalletModel.findOneAndUpdate(
      SCOPE_BYPASS(
        actor,
        Permission.paymentsRecord,
        scopeToActor(actor, { partnerId }, 'partnerId'),
      ),
      {
        $setOnInsert: {
          partnerId,
          balancePaise: 0,
          heldPaise: 0,
          currency: 'INR',
          status: 'active',
        },
      },
      { upsert: true, returnDocument: 'after', session, setDefaultsOnInsert: true },
    );
  }

  async findWalletForAdjustment(actor: Actor, partnerId: Types.ObjectId, session: ClientSession) {
    requireAdjustmentAdmin(actor);
    const wallet = await WalletModel.findOne(
      scopeToActor(actor, { partnerId, status: 'active' }, 'partnerId'),
    )
      .session(session)
      .lean();
    if (!wallet) throw new NotFoundException('Active partner wallet not found.');
    return wallet;
  }

  async listAdjustmentWallets(actor: Actor) {
    requireAdjustmentAdmin(actor);
    return WalletModel.find(scopeToActor(actor, { status: 'active' }, 'partnerId'))
      .select('partnerId balancePaise currency status')
      .sort({ partnerId: 1 })
      .limit(500)
      .lean();
  }

  async applyManualAdjustment(
    actor: Actor,
    input: {
      partnerId: Types.ObjectId;
      walletId: Types.ObjectId;
      direction: WalletAdjustmentDirection;
      amountPaise: number;
    },
    session: ClientSession,
  ) {
    requireAdjustmentAdmin(actor);
    if (!Number.isSafeInteger(input.amountPaise) || input.amountPaise <= 0)
      throw new ConflictException({
        code: 'WALLET_ADJUSTMENT_INVALID_AMOUNT',
        message: 'Adjustment amount must be positive integer paise.',
      });
    const increment = input.direction === 'debit' ? -input.amountPaise : input.amountPaise;
    const wallet = await WalletModel.findOneAndUpdate(
      scopeToActor(
        actor,
        {
          _id: input.walletId,
          partnerId: input.partnerId,
          status: 'active',
          ...(input.direction === 'debit'
            ? {
                $expr: {
                  $gte: [{ $subtract: ['$balancePaise', '$heldPaise'] }, input.amountPaise],
                },
              }
            : { balancePaise: { $lte: maxSafePaise - input.amountPaise } }),
        },
        'partnerId',
      ),
      { $inc: { balancePaise: increment } },
      { returnDocument: 'after', session },
    ).lean();
    if (wallet) return wallet;

    const activeWallet = await WalletModel.findOne(
      scopeToActor(
        actor,
        { _id: input.walletId, partnerId: input.partnerId, status: 'active' },
        'partnerId',
      ),
    )
      .session(session)
      .select('_id')
      .lean();
    if (!activeWallet) throw new NotFoundException('Active partner wallet not found.');
    throw new ConflictException({
      code:
        input.direction === 'debit'
          ? 'WALLET_ADJUSTMENT_INSUFFICIENT_BALANCE'
          : 'WALLET_ADJUSTMENT_BALANCE_LIMIT',
      message:
        input.direction === 'debit'
          ? 'This debit would make the available balance negative.'
          : 'This credit would exceed the safe integer-paise balance limit.',
    });
  }
}
