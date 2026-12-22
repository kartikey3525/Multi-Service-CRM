import mongoose, { Schema, Types } from 'mongoose';

export interface LedgerEntryRecord {
  partnerId: Types.ObjectId;
  walletId: Types.ObjectId;
  type: 'credit' | 'debit' | 'commission' | 'order_hold_release';
  direction?: 'credit';
  amountPaise: number;
  balanceAfterPaise: number;
  referenceType: 'topup' | 'order' | 'adjustment' | 'commission' | 'payout';
  sourcePaise?: number;
  ruleId?: Types.ObjectId;
  ruleVersion?: number;
  referenceId: Types.ObjectId;
  idempotencyKey: string;
  description: string;
  createdBy: Types.ObjectId;
  createdAt: Date;
}

const positivePaise = {
  validator: (value: number) => Number.isSafeInteger(value) && value > 0,
  message: 'Ledger amounts must be positive safe integer paise.',
};
const nonNegativePaise = {
  validator: (value: number) => Number.isSafeInteger(value) && value >= 0,
  message: 'Ledger balances must be non-negative safe integer paise.',
};

const ledgerEntrySchema = new Schema<LedgerEntryRecord>(
  {
    partnerId: { type: Schema.Types.ObjectId, required: true },
    walletId: { type: Schema.Types.ObjectId, required: true },
    type: {
      type: String,
      enum: ['credit', 'debit', 'commission', 'order_hold_release'],
      required: true,
    },
    direction: { type: String, enum: ['credit'] },
    amountPaise: { type: Number, required: true, validate: positivePaise },
    balanceAfterPaise: { type: Number, required: true, validate: nonNegativePaise },
    referenceType: {
      type: String,
      enum: ['topup', 'order', 'adjustment', 'commission', 'payout'],
      required: true,
    },
    sourcePaise: { type: Number, min: 0, validate: Number.isSafeInteger },
    ruleId: Schema.Types.ObjectId,
    ruleVersion: { type: Number, min: 0, validate: Number.isSafeInteger },
    referenceId: { type: Schema.Types.ObjectId, required: true },
    idempotencyKey: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true, maxlength: 240 },
    createdBy: { type: Schema.Types.ObjectId, required: true },
    createdAt: { type: Date, required: true, default: Date.now },
  },
  { collection: 'ledger_entries', strict: 'throw', versionKey: false, timestamps: false },
);
ledgerEntrySchema.index({ idempotencyKey: 1 }, { unique: true, name: 'ledger_idempotency_unique' });
ledgerEntrySchema.index({ partnerId: 1, createdAt: -1 }, { name: 'ledger_partner_created' });

const immutableConnection = mongoose.connection.useDb(
  process.env.MONGODB_IMMUTABLE_DATABASE ?? 'crm_immutable',
  { useCache: true },
);

export const LedgerEntryModel =
  (immutableConnection.models.LedgerEntry as mongoose.Model<LedgerEntryRecord> | undefined) ??
  immutableConnection.model<LedgerEntryRecord>('LedgerEntry', ledgerEntrySchema, 'ledger_entries');
