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
