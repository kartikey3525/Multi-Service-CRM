import mongoose, { Schema, Types } from 'mongoose';

const paise = { type: Number, min: 0, validate: Number.isSafeInteger };

export interface PayoutRequestRecord {
  _id: Types.ObjectId;
  partnerId: Types.ObjectId;
  amountPaise: number;
  tdsPaise: number;
  netPaise: number;
  status: 'pending' | 'batched' | 'cancelled' | 'paid';
  createdAt: Date;
  updatedAt: Date;
  idempotencyKey: string;
  batchId?: Types.ObjectId;
  financialYear: string;
  tdsBasisPaise: number;
  tdsDuePaise: number;
  tdsAppliedPaise: number;
  tdsShortfallPaise: number;
}
export interface PayoutBatchRecord {
  _id: Types.ObjectId;
  createdBy: Types.ObjectId;
  totalPaise: number;
  status: 'draft' | 'exported' | 'paid' | 'cancelled';
  createdAt: Date;
  updatedAt: Date;
  tdsPaise: number;
  netPaise: number;
  bankReference?: string;
  paidAt?: Date;
}
export interface PayoutBatchEntryRecord {
  _id: Types.ObjectId;
  batchId: Types.ObjectId;
  requestId: Types.ObjectId;
  partnerId: Types.ObjectId;
  amountPaise: number;
  tdsPaise: number;
  netPaise: number;
  createdAt: Date;
  financialYear: string;
  tdsBasisPaise: number;
  tdsDuePaise: number;
  tdsAppliedPaise: number;
  tdsShortfallPaise: number;
}
export interface PayoutSettingsRecord {
  _id: Types.ObjectId;
  minimumPayoutPaise: number;
  approved: boolean;
  requestSequence: number;
  tdsRateBps?: number;
  tdsThresholdPaise?: number;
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
    batchId: { type: Schema.Types.ObjectId },
    financialYear: { type: String },
    tdsBasisPaise: { type: Number, required: false, validate: Number.isSafeInteger },
    tdsDuePaise: { ...paise, required: false },
    tdsAppliedPaise: { ...paise, required: false },
    tdsShortfallPaise: { ...paise, required: false },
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
    tdsRateBps: { type: Number, min: 0, max: 10000, validate: Number.isSafeInteger },
    tdsThresholdPaise: { ...paise, validate: Number.isSafeInteger },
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
    tdsPaise: { ...paise, required: true, default: 0 },
    netPaise: { ...paise, required: true, default: 0 },
    bankReference: { type: String, trim: true, maxlength: 120 },
    paidAt: { type: Date },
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
    tdsPaise: { ...paise, required: true, default: 0 },
    netPaise: { ...paise, required: true, default: 0 },
    createdAt: { type: Date, required: true, default: Date.now },
    financialYear: { type: String, required: true },
    tdsBasisPaise: { type: Number, required: true, validate: Number.isSafeInteger },
    tdsDuePaise: { ...paise, required: true },
    tdsAppliedPaise: { ...paise, required: true },
    tdsShortfallPaise: { ...paise, required: true },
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

const tdsLockSchema = new Schema(
  {
    partnerId: { type: Schema.Types.ObjectId, required: true },
    financialYear: { type: String, required: true },
    version: { type: Number, required: true, default: 0 },
  },
  { collection: 'payout_tds_locks', strict: 'throw' },
);
tdsLockSchema.index(
  { partnerId: 1, financialYear: 1 },
  { unique: true, name: 'payout_tds_lock_unique' },
);
export const PayoutTdsLockModel =
  mongoose.models.PayoutTdsLock ?? mongoose.model('PayoutTdsLock', tdsLockSchema);
