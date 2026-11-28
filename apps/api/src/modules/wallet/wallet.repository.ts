import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import { Types, type ClientSession } from 'mongoose';
import { scopeToActor, type Actor } from '../../common/actor';
import { TopupModel, WalletModel, type TopupRecord } from './models';

function requirePermission(actor: Actor, permission: string) {
  if (!actor.permissions.has(permission))
    throw new ForbiddenException('Wallet access is not permitted.');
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

  async listPendingTopupsForFinance(actor: Actor, page: number, pageSize: number) {
    requirePermission(actor, Permission.walletTopupApprove);
    if (actor.kind !== 'admin')
      throw new ForbiddenException('Finance administrator access is required.');
    const [items, total] = await Promise.all([
      TopupModel.find(scopeToActor(actor, { status: 'pending' }, 'partnerId'))
        .select(
          '_id partnerId walletId amountPaise paymentDate reference status proofContentType proofSizeBytes createdAt',
        )
        .sort({ createdAt: 1, _id: 1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .lean(),
      TopupModel.countDocuments(scopeToActor(actor, { status: 'pending' }, 'partnerId')),
    ]);
    return { items, total };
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
}
