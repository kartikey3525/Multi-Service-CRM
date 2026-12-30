import mongoose, { Schema, Types } from 'mongoose';
export interface LeadPageRecord {
  _id: Types.ObjectId;
  partnerId: Types.ObjectId;
  slug: string;
  title: string;
  published: boolean;
  createdAt: Date;
  updatedAt: Date;
}
const pageSchema = new Schema<LeadPageRecord>(
  {
    partnerId: { type: Schema.Types.ObjectId, required: true },
    slug: { type: String, required: true, unique: true },
    title: { type: String, required: true },
    published: { type: Boolean, required: true, default: false },
  },
  { collection: 'crm_lead_pages', timestamps: true },
);
export const LeadPageModel =
  (mongoose.models.CrmLeadPage as mongoose.Model<LeadPageRecord> | undefined) ??
  mongoose.model<LeadPageRecord>('CrmLeadPage', pageSchema);
