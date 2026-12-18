import mongoose, { Schema, Types } from 'mongoose';

const paise = { type: Number, min: 0, validate: Number.isSafeInteger };

export interface PayoutRequestRecord {
  _id: Types.ObjectId;
  partnerId: Types.ObjectId;
  amountPaise: number;
  status: 'pending' | 'batched' | 'cancelled' | 'paid';
  createdAt: Date;
  updatedAt: Date;
  idempotencyKey: string;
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
export interface PayoutSettingsRecord {
  _id: Types.ObjectId;
  minimumPayoutPaise: number;
  approved: boolean;
  requestSequence: number;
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
    idempotencyKey: { type: String, required: true, trim: true },
  },
  { collection: 'payout_requests', timestamps: true, strict: 'throw' },
);
requestSchema.index(
  { partnerId: 1, status: 1, createdAt: -1 },
  { name: 'payout_requests_partner_status_created' },
);
requestSchema.index(
  { partnerId: 1, idempotencyKey: 1 },
  { unique: true, name: 'payout_requests_partner_idempotency_unique' },
);

const settingsSchema = new Schema(
  {
    minimumPayoutPaise: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    approved: { type: Boolean, required: true, default: false },
    requestSequence: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: Number.isSafeInteger,
    },
  },
  { collection: 'payout_settings', timestamps: true, strict: 'throw' },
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
export const PayoutSettingsModel = ((mongoose.models.PayoutSettings as
  mongoose.Model<PayoutSettingsRecord> | undefined) ??
  mongoose.model<PayoutSettingsRecord>(
    'PayoutSettings',
    settingsSchema,
  )) as unknown as mongoose.Model<PayoutSettingsRecord>;
