import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { ClientSession } from 'mongoose';
import { Types } from 'mongoose';
import { scopeToActor, type Actor } from '../../common/actor';
import {
  WalletAdjustmentModel,
  type WalletAdjustmentDirection,
  type WalletAdjustmentReasonCode,
} from './wallet-adjustment.models';

function requireAdjustmentAdmin(actor: Actor) {
  if (actor.kind !== 'admin' || !actor.permissions.has(Permission.walletAdjust))
    throw new ForbiddenException('Wallet adjustment permission is required.');
}

@Injectable()
export class WalletAdjustmentRepository {
  async create(
    actor: Actor,
    input: {
      partnerId: Types.ObjectId;
      walletId: Types.ObjectId;
      direction: WalletAdjustmentDirection;
      reasonCode: WalletAdjustmentReasonCode;
      amountPaise: number;
      note: string;
    },
    session: ClientSession,
  ) {
    requireAdjustmentAdmin(actor);
    const [adjustment] = await WalletAdjustmentModel.create(
      [
        {
          ...input,
          status: 'pending',
          requestedByUserId: new Types.ObjectId(actor.userId),
        },
      ],
      { session },
    );
    if (!adjustment) throw new Error('Wallet adjustment request was not persisted.');
    return adjustment.toObject();
  }

  async list(
    actor: Actor,
    input: {
      page: number;
      pageSize: number;
      status: 'all' | 'pending' | 'approved' | 'rejected';
      partnerId?: Types.ObjectId;
    },
  ) {
    requireAdjustmentAdmin(actor);
    const filter = {
      ...(input.status === 'all' ? {} : { status: input.status }),
      ...(input.partnerId ? { partnerId: input.partnerId } : {}),
    };
    const [items, total] = await Promise.all([
      WalletAdjustmentModel.find(scopeToActor(actor, filter, 'partnerId'))
        .select(
          '_id partnerId walletId direction reasonCode amountPaise note status requestedByUserId approvedByUserId approvedAt rejectedByUserId rejectedAt decisionNote createdAt updatedAt',
        )
        .sort({ createdAt: -1, _id: -1 })
        .skip((input.page - 1) * input.pageSize)
        .limit(input.pageSize)
        .lean(),
      WalletAdjustmentModel.countDocuments(scopeToActor(actor, filter, 'partnerId')),
    ]);
    return { items, total };
  }

  async findForApproval(actor: Actor, id: Types.ObjectId, session: ClientSession) {
    requireAdjustmentAdmin(actor);
    const adjustment = await WalletAdjustmentModel.findOne(
      scopeToActor(actor, { _id: id }, 'partnerId'),
    )
      .session(session)
      .lean();
    if (!adjustment) throw new NotFoundException('Wallet adjustment request not found.');
    return adjustment;
  }

  async approvePending(actor: Actor, id: Types.ObjectId, session: ClientSession) {
    requireAdjustmentAdmin(actor);
    const adjustment = await WalletAdjustmentModel.findOneAndUpdate(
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
    if (!adjustment)
      throw new ConflictException({
        code: 'WALLET_ADJUSTMENT_INVALID_TRANSITION',
        message: 'This adjustment is no longer pending. Refresh and retry.',
      });
    return adjustment;
  }

  async rejectPending(actor: Actor, id: Types.ObjectId, reason: string, session: ClientSession) {
    requireAdjustmentAdmin(actor);
    const adjustment = await WalletAdjustmentModel.findOneAndUpdate(
      scopeToActor(actor, { _id: id, status: 'pending' }, 'partnerId'),
      {
        $set: {
          status: 'rejected',
          rejectedByUserId: new Types.ObjectId(actor.userId),
          rejectedAt: new Date(),
          decisionNote: reason,
        },
      },
      { returnDocument: 'after', runValidators: true, session },
    ).lean();
    if (!adjustment)
      throw new ConflictException({
        code: 'WALLET_ADJUSTMENT_INVALID_TRANSITION',
        message: 'Only pending adjustment requests can be rejected.',
      });
    return adjustment;
  }
}
