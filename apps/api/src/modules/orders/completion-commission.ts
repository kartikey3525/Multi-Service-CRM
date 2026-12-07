import mongoose from 'mongoose';
import type { Actor } from '../../common/actor';
import type { OrderRecord } from './models';

export const ORDER_COMPLETION_COMMISSION = Symbol('ORDER_COMPLETION_COMMISSION');
export interface CompletionCommission {
  creditForCompletion(
    actor: Actor,
    order: Readonly<OrderRecord>,
    amountPaise: number,
    session: mongoose.ClientSession,
    walletId?: mongoose.Types.ObjectId,
  ): Promise<unknown>;
}
