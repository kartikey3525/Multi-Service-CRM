import mongoose, { Schema, Types } from 'mongoose';

const paise = { type: Number, min: 0, validate: Number.isSafeInteger };

export interface PayoutRequestRecord {
  _id: Types.ObjectId;
  partnerId: Types.ObjectId;
  amountPaise: number;
  status: 'pending' | 'batched' | 'cancelled' | 'paid';
  createdAt: Date;
  updatedAt: Date;
}
export interface PayoutBatchRecord {
  _id: Types.ObjectId;
  createdBy: Types.ObjectId;
  totalPaise: number;
  status: 'draft' | 'exported' | 'paid' | 'cancelled';
  createdAt: Date;
  updatedAt: Date;
}
export interface PayoutBatchEntryRecord {
  _id: Types.ObjectId;
  batchId: Types.ObjectId;
  requestId: Types.ObjectId;
  partnerId: Types.ObjectId;
  amountPaise: number;
  createdAt: Date;
}

const requestSchema = new Schema<PayoutRequestRecord>(
  {
    partnerId: { type: Schema.Types.ObjectId, required: true },
    amountPaise: { ...paise, required: true },
    status: {
      type: String,
      enum: ['pending', 'batched', 'cancelled', 'paid'],
      required: true,
      default: 'pending',
    },
  },
  { collection: 'payout_requests', timestamps: true, strict: 'throw' },
);
requestSchema.index(
  { partnerId: 1, status: 1, createdAt: -1 },
  { name: 'payout_requests_partner_status_created' },
);

const batchSchema = new Schema<PayoutBatchRecord>(
  {
    createdBy: { type: Schema.Types.ObjectId, required: true },
    totalPaise: { ...paise, required: true },
    status: {
      type: String,
      enum: ['draft', 'exported', 'paid', 'cancelled'],
      required: true,
      default: 'draft',
    },
  },
  { collection: 'payout_batches', timestamps: true, strict: 'throw' },
);
batchSchema.index({ status: 1, createdAt: -1 }, { name: 'payout_batches_status_created' });

const entrySchema = new Schema<PayoutBatchEntryRecord>(
  {
    batchId: { type: Schema.Types.ObjectId, required: true },
    requestId: { type: Schema.Types.ObjectId, required: true },
    partnerId: { type: Schema.Types.ObjectId, required: true },
    amountPaise: { ...paise, required: true },
    createdAt: { type: Date, required: true, default: Date.now },
  },
  { collection: 'payout_batch_entries', versionKey: false, strict: 'throw' },
);
entrySchema.index({ requestId: 1 }, { unique: true, name: 'payout_batch_entries_request_unique' });
entrySchema.index({ batchId: 1, partnerId: 1 }, { name: 'payout_batch_entries_batch_partner' });

export const PayoutRequestModel =
  (mongoose.models.PayoutRequest as mongoose.Model<PayoutRequestRecord> | undefined) ??
  mongoose.model('PayoutRequest', requestSchema);
export const PayoutBatchModel =
  (mongoose.models.PayoutBatch as mongoose.Model<PayoutBatchRecord> | undefined) ??
  mongoose.model('PayoutBatch', batchSchema);
export const PayoutBatchEntryModel =
  (mongoose.models.PayoutBatchEntry as mongoose.Model<PayoutBatchEntryRecord> | undefined) ??
  mongoose.model('PayoutBatchEntry', entrySchema);
