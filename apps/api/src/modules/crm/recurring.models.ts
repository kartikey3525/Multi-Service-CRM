import mongoose, { Schema, Types } from 'mongoose';
import type { RecurringCadence } from './recurring.rules';

export type RecurringOfferStatus = 'offered';
export interface RecurringOfferRecord {
  _id: Types.ObjectId;
  partnerId: Types.ObjectId;
  customerId: Types.ObjectId;
  sourceOrderId: Types.ObjectId;
  cadence: RecurringCadence;
  nextDueAt: Date;
  status: RecurringOfferStatus;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<RecurringOfferRecord>(
  {
    partnerId: { type: Schema.Types.ObjectId, required: true, index: true },
    customerId: { type: Schema.Types.ObjectId, required: true },
    sourceOrderId: { type: Schema.Types.ObjectId, required: true },
    cadence: { type: String, required: true, enum: ['monthly', 'quarterly', 'annual'] },
    nextDueAt: { type: Date, required: true },
    status: { type: String, required: true, enum: ['offered'], default: 'offered' },
  },
  { timestamps: true, collection: 'crm_recurring_offers' },
);
schema.index(
  { partnerId: 1, sourceOrderId: 1 },
  { unique: true, name: 'crm_recurring_offers_partner_order_unique' },
);
schema.index({ partnerId: 1, nextDueAt: 1 }, { name: 'crm_recurring_offers_partner_due' });

export const RecurringOfferModel =
  (mongoose.models.CrmRecurringOffer as mongoose.Model<RecurringOfferRecord> | undefined) ??
  mongoose.model<RecurringOfferRecord>('CrmRecurringOffer', schema);
