import mongoose, { Schema, Types } from 'mongoose';

export interface WalletRecord {
  partnerId: Types.ObjectId;
  balancePaise: number;
  heldPaise: number;
  currency: 'INR';
  status: 'active' | 'frozen';
  createdAt: Date;
  updatedAt: Date;
}

export interface TopupRecord {
  partnerId: Types.ObjectId;
  walletId: Types.ObjectId;
  amountPaise: number;
  paymentDate: Date;
  reference: string;
  referenceKey: string;
  requestedByUserId?: Types.ObjectId;
  approvedByUserId?: Types.ObjectId;
  approvedAt?: Date;
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason?: string;
  proofFileKey: string;
  proofContentType: 'application/pdf' | 'image/jpeg' | 'image/png';
  proofSizeBytes: number;
  createdAt: Date;
  updatedAt: Date;
}

const integerPaise = {
  validator: (value: number) => Number.isSafeInteger(value) && value >= 0,
  message: 'Wallet balances must be non-negative safe integer paise.',
};

const walletSchema = new Schema<WalletRecord>(
  {
    partnerId: { type: Schema.Types.ObjectId, required: true },
    balancePaise: { type: Number, required: true, default: 0, validate: integerPaise },
    heldPaise: { type: Number, required: true, default: 0, validate: integerPaise },
    currency: { type: String, enum: ['INR'], required: true, default: 'INR' },
    status: { type: String, enum: ['active', 'frozen'], required: true, default: 'active' },
  },
  { timestamps: true, collection: 'wallets', strict: 'throw' },
);
walletSchema.index({ partnerId: 1 }, { unique: true, name: 'wallets_partner_unique' });

export const WalletModel =
  (mongoose.models.PartnerWallet as mongoose.Model<WalletRecord> | undefined) ??
  mongoose.model<WalletRecord>('PartnerWallet', walletSchema, 'wallets');

const topupSchema = new Schema<TopupRecord>(
  {
    partnerId: { type: Schema.Types.ObjectId, required: true },
    walletId: { type: Schema.Types.ObjectId, required: true },
    amountPaise: {
      type: Number,
      required: true,
      validate: {
        validator: (value: number) => Number.isSafeInteger(value) && value > 0,
        message: 'Top-up amounts must be positive safe integer paise.',
      },
    },
    paymentDate: { type: Date, required: true },
    reference: { type: String, required: true, trim: true, maxlength: 120 },
    referenceKey: { type: String, required: true, lowercase: true, trim: true },
    requestedByUserId: { type: Schema.Types.ObjectId },
    approvedByUserId: { type: Schema.Types.ObjectId },
    approvedAt: Date,
    status: { type: String, enum: ['pending', 'approved', 'rejected'], required: true },
    rejectionReason: { type: String, trim: true, maxlength: 500 },
    proofFileKey: { type: String, required: true, select: false },
    proofContentType: {
      type: String,
      enum: ['application/pdf', 'image/jpeg', 'image/png'],
      required: true,
    },
    proofSizeBytes: { type: Number, required: true, min: 1, max: 10 * 1024 * 1024 },
  },
  { timestamps: true, collection: 'topups', strict: 'throw' },
);
topupSchema.index({ partnerId: 1, createdAt: -1 }, { name: 'topups_partner_created' });
topupSchema.index({ status: 1, createdAt: 1 }, { name: 'topups_status_created' });
topupSchema.index({ referenceKey: 1 }, { unique: true, name: 'topups_reference_unique' });

export const TopupModel =
  (mongoose.models.WalletTopup as mongoose.Model<TopupRecord> | undefined) ??
  mongoose.model<TopupRecord>('WalletTopup', topupSchema, 'topups');
