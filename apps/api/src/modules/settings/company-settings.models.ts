import mongoose, { Schema, Types } from 'mongoose';
export interface CompanySettingsRecord {
  _id: Types.ObjectId;
  key: 'company';
  companyName: string;
  address: string;
  gstin: string;
  updatedBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}
const schema = new Schema<CompanySettingsRecord>(
  {
    key: { type: String, enum: ['company'], unique: true, required: true },
    companyName: { type: String, required: true, trim: true, maxlength: 200 },
    address: { type: String, required: true, trim: true, maxlength: 500 },
    gstin: { type: String, required: true, uppercase: true, match: /^[0-9A-Z]{15}$/ },
    updatedBy: { type: Schema.Types.ObjectId, required: true },
  },
  { collection: 'company_settings', strict: 'throw', timestamps: true },
);
export const CompanySettingsModel =
  (mongoose.models.CompanySettings as mongoose.Model<CompanySettingsRecord> | undefined) ??
  mongoose.model<CompanySettingsRecord>('CompanySettings', schema);
