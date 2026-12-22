import mongoose, { Schema, Types } from 'mongoose';
export interface ContentRecord {
  _id: Types.ObjectId;
  title: string;
  body: string;
  type: 'lesson';
  audience: 'all' | 'partner';
  status: 'draft' | 'published';
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}
const schema = new Schema<ContentRecord>(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    body: { type: String, required: true, trim: true, maxlength: 10000 },
    type: { type: String, enum: ['lesson'], required: true },
    audience: { type: String, enum: ['all', 'partner'], required: true },
    status: { type: String, enum: ['draft', 'published'], required: true },
    createdBy: { type: Schema.Types.ObjectId, required: true },
  },
  { collection: 'content_items', strict: 'throw', timestamps: true },
);
schema.index({ status: 1, audience: 1, createdAt: -1 });
export const ContentModel =
  (mongoose.models.ContentItem as mongoose.Model<ContentRecord> | undefined) ??
  mongoose.model<ContentRecord>('ContentItem', schema);
