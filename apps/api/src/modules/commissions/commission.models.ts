import mongoose, { Schema, Types } from 'mongoose';

export interface CommissionRuleRecord {
  _id: Types.ObjectId;
  serviceId?: Types.ObjectId;
  planId?: Types.ObjectId;
  partnerId?: Types.ObjectId;
  tier?: 'master_distributor' | 'distributor' | 'retailer';
  rateBps?: number;
  flatPaise?: number;
  priority: number;
  effectiveFrom: Date;
  effectiveTo?: Date;
  approvedAt: Date;
  version: number;
  active: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface CommissionEntryRecord {
  _id: Types.ObjectId;
  walletId: Types.ObjectId;
  partnerId: Types.ObjectId;
  orderId: Types.ObjectId;
  type: 'commission';
  direction: 'credit' | 'reversal';
  amountPaise: number;
  sourcePaise: number;
  rateBps?: number;
  flatPaise?: number;
  ruleId?: Types.ObjectId;
  ruleVersion: number;
  idempotencyKey: string;
  createdBy: Types.ObjectId;
  createdAt: Date;
}

const paise = { type: Number, min: 0, validate: Number.isSafeInteger };
const ruleSchema = new Schema<CommissionRuleRecord>(
  {
    serviceId: Schema.Types.ObjectId,
    planId: Schema.Types.ObjectId,
    partnerId: Schema.Types.ObjectId,
    tier: { type: String, enum: ['master_distributor', 'distributor', 'retailer'] },
    rateBps: { ...paise, max: 100000 },
    flatPaise: paise,
    priority: { type: Number, required: true, default: 0, min: 0, validate: Number.isSafeInteger },
    effectiveFrom: { type: Date, required: true },
    effectiveTo: Date,
    approvedAt: { type: Date, required: true },
    version: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    active: { type: Boolean, required: true, default: true },
  },
  { collection: 'commission_rules', timestamps: true, strict: 'throw' },
);

const entrySchema = new Schema<CommissionEntryRecord>(
  {
    walletId: { type: Schema.Types.ObjectId, required: true },
    partnerId: { type: Schema.Types.ObjectId, required: true },
    orderId: { type: Schema.Types.ObjectId, required: true },
    type: { type: String, enum: ['commission'], required: true },
    direction: { type: String, enum: ['credit', 'reversal'], required: true },
    amountPaise: { ...paise, required: true },
    sourcePaise: { ...paise, required: true },
    rateBps: paise,
    flatPaise: paise,
    ruleId: Schema.Types.ObjectId,
    ruleVersion: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
    idempotencyKey: { type: String, required: true },
    createdBy: { type: Schema.Types.ObjectId, required: true },
    createdAt: { type: Date, required: true, default: Date.now },
  },
  { collection: 'commission_entries', versionKey: false, timestamps: false, strict: 'throw' },
);
entrySchema.index(
  { orderId: 1, partnerId: 1, type: 1 },
  { unique: true, name: 'commission_entries_order_partner_type_unique' },
);
entrySchema.index({ partnerId: 1, createdAt: -1 }, { name: 'commission_entries_partner_created' });

export const CommissionRuleModel =
  (mongoose.models.CommissionRule as mongoose.Model<CommissionRuleRecord> | undefined) ??
  mongoose.model<CommissionRuleRecord>('CommissionRule', ruleSchema);
const immutable = mongoose.connection.useDb(
  process.env.MONGODB_IMMUTABLE_DATABASE ?? 'crm_immutable',
  { useCache: true },
);
export const CommissionEntryModel =
  (immutable.models.CommissionEntry as mongoose.Model<CommissionEntryRecord> | undefined) ??
  immutable.model<CommissionEntryRecord>('CommissionEntry', entrySchema);
