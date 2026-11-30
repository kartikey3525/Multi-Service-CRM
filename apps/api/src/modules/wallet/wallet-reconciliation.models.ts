import mongoose, { Schema, Types } from 'mongoose';

export type WalletReconciliationAlertKind =
  'balance_mismatch' | 'orphan_hold' | 'duplicate_reference' | 'missing_business_record';

export interface WalletReconciliationAlertRecord {
  fingerprint: string;
  partnerId: Types.ObjectId;
  walletId: Types.ObjectId;
  kind: WalletReconciliationAlertKind;
  details: Record<string, string | number>;
  firstRunId: string;
  lastRunId: string;
  firstSeenAt: Date;
  lastSeenAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const alertSchema = new Schema<WalletReconciliationAlertRecord>(
  {
    fingerprint: { type: String, required: true, trim: true, maxlength: 240 },
    partnerId: { type: Schema.Types.ObjectId, required: true },
    walletId: { type: Schema.Types.ObjectId, required: true },
    kind: {
      type: String,
      enum: ['balance_mismatch', 'orphan_hold', 'duplicate_reference', 'missing_business_record'],
      required: true,
    },
    details: { type: Schema.Types.Mixed, required: true },
    firstRunId: { type: String, required: true },
    lastRunId: { type: String, required: true },
    firstSeenAt: { type: Date, required: true },
    lastSeenAt: { type: Date, required: true },
  },
  { timestamps: true, collection: 'wallet_reconciliation_alerts', strict: 'throw' },
);
alertSchema.index(
  { fingerprint: 1 },
  { unique: true, name: 'wallet_reconciliation_fingerprint_unique' },
);
alertSchema.index(
  { partnerId: 1, createdAt: -1, _id: -1 },
  { name: 'wallet_reconciliation_partner_created' },
);

export const WalletReconciliationAlertModel =
  (mongoose.models.WalletReconciliationAlert as
    mongoose.Model<WalletReconciliationAlertRecord> | undefined) ??
  mongoose.model<WalletReconciliationAlertRecord>(
    'WalletReconciliationAlert',
    alertSchema,
    'wallet_reconciliation_alerts',
  );
