import mongoose, { Schema, Types } from 'mongoose';

export interface OrderStatusLinkRecord {
  _id: Types.ObjectId;
  partnerId: Types.ObjectId;
  orderId: Types.ObjectId;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
  createdBy: Types.ObjectId;
  createdAt: Date;
}

const orderStatusLinkSchema = new Schema<OrderStatusLinkRecord>(
  {
    partnerId: { type: Schema.Types.ObjectId, required: true },
    orderId: { type: Schema.Types.ObjectId, required: true },
    tokenHash: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, required: true },
    createdAt: { type: Date, required: true, default: Date.now },
  },
  { collection: 'order_status_links', strict: 'throw', versionKey: false },
);
orderStatusLinkSchema.index(
  { tokenHash: 1 },
  { unique: true, name: 'order_status_link_token_unique' },
);
orderStatusLinkSchema.index(
  { orderId: 1 },
  {
    unique: true,
    name: 'order_status_link_active_order_unique',
    partialFilterExpression: { revokedAt: null },
  },
);

export const OrderStatusLinkModel =
  (mongoose.models.OrderStatusLink as mongoose.Model<OrderStatusLinkRecord> | undefined) ??
  mongoose.model<OrderStatusLinkRecord>('OrderStatusLink', orderStatusLinkSchema);
