import mongoose, { Schema, Types } from 'mongoose';

export type WalletAdjustmentDirection = 'credit' | 'debit';
export type WalletAdjustmentReasonCode = 'manual_credit' | 'manual_debit' | 'correction';

export interface WalletAdjustmentRecord {
  partnerId: Types.ObjectId;
  walletId: Types.ObjectId;
  direction: WalletAdjustmentDirection;
  reasonCode: WalletAdjustmentReasonCode;
  amountPaise: number;
  note: string;
  status: 'pending' | 'approved' | 'rejected';
  requestedByUserId: Types.ObjectId;
  approvedByUserId?: Types.ObjectId;
  approvedAt?: Date;
  rejectedByUserId?: Types.ObjectId;
  rejectedAt?: Date;
  decisionNote?: string;
  createdAt: Date;
  updatedAt: Date;
}

const walletAdjustmentSchema = new Schema<WalletAdjustmentRecord>(
  {
    partnerId: { type: Schema.Types.ObjectId, required: true },
    walletId: { type: Schema.Types.ObjectId, required: true },
    direction: { type: String, enum: ['credit', 'debit'], required: true },
    reasonCode: {
      type: String,
      enum: ['manual_credit', 'manual_debit', 'correction'],
      required: true,
    },
    amountPaise: {
      type: Number,
      required: true,
      validate: {
        validator: (value: number) => Number.isSafeInteger(value) && value > 0,
        message: 'Adjustment amount must be positive safe integer paise.',
      },
    },
    note: { type: String, required: true, trim: true, minlength: 1, maxlength: 500 },
    status: { type: String, enum: ['pending', 'approved', 'rejected'], required: true },
    requestedByUserId: { type: Schema.Types.ObjectId, required: true },
    approvedByUserId: { type: Schema.Types.ObjectId },
    approvedAt: Date,
    rejectedByUserId: Schema.Types.ObjectId,
    rejectedAt: Date,
    decisionNote: { type: String, trim: true, minlength: 1, maxlength: 500 },
  },
  { timestamps: true, collection: 'wallet_adjustments', strict: 'throw' },
);
walletAdjustmentSchema.index(
  { partnerId: 1, createdAt: -1, _id: -1 },
  { name: 'wallet_adjustments_partner_created' },
);
walletAdjustmentSchema.index(
  { status: 1, createdAt: 1, _id: 1 },
  { name: 'wallet_adjustments_status_created' },
);

export const WalletAdjustmentModel =
  (mongoose.models.WalletAdjustment as mongoose.Model<WalletAdjustmentRecord> | undefined) ??
  mongoose.model<WalletAdjustmentRecord>(
    'WalletAdjustment',
    walletAdjustmentSchema,
    'wallet_adjustments',
  );
