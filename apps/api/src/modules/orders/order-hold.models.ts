import mongoose, { Schema } from 'mongoose';
import { Types } from 'mongoose';

export interface OrderHoldRecord {
  orderId: Types.ObjectId;
  walletId: Types.ObjectId;
  partnerId: Types.ObjectId;
  amountPaise: number;
  pricingRevision: number;
  status: 'active' | 'settled' | 'released';
  settledAt?: Date;
}

const positivePaise = { type: Number, required: true, min: 1, validate: Number.isSafeInteger };

const schema = new Schema(
  {
    orderId: { type: Schema.Types.ObjectId, required: true },
    walletId: { type: Schema.Types.ObjectId, required: true },
    partnerId: { type: Schema.Types.ObjectId, required: true },
    amountPaise: positivePaise,
    pricingRevision: positivePaise,
    status: { type: String, enum: ['active', 'settled', 'released'], required: true },
    settledAt: Date,
  },
  { timestamps: true, collection: 'order_holds', strict: 'throw' },
);

schema.index({ orderId: 1 }, { unique: true, name: 'order_holds_order_unique' });
schema.index(
  { walletId: 1, partnerId: 1, status: 1 },
  { name: 'order_holds_wallet_partner_status' },
);

export const OrderHoldModel =
  (mongoose.models.OrderHold as mongoose.Model<OrderHoldRecord> | undefined) ??
  mongoose.model<OrderHoldRecord>('OrderHold', schema);
