import mongoose, { Schema, Types } from 'mongoose';

export interface OrderDocumentRecord {
  _id: Types.ObjectId;
  orderId: Types.ObjectId;
  partnerId: Types.ObjectId;
  fileKey: string;
  contentType: string;
  sizeBytes: number;
  visibility: 'private';
  status: 'attached' | 'completed';
  createdBy: Types.ObjectId;
  createdAt: Date;
  completedAt?: Date;
}

const schema = new Schema<OrderDocumentRecord>(
  {
    orderId: { type: Schema.Types.ObjectId, required: true },
    partnerId: { type: Schema.Types.ObjectId, required: true },
    fileKey: { type: String, required: true, select: false },
    contentType: { type: String, required: true, trim: true },
    sizeBytes: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    visibility: { type: String, enum: ['private'], required: true, default: 'private' },
    status: { type: String, enum: ['attached', 'completed'], required: true },
    createdBy: { type: Schema.Types.ObjectId, required: true },
    completedAt: Date,
  },
  {
    collection: 'order_documents',
    timestamps: { createdAt: true, updatedAt: false },
    strict: 'throw',
  },
);
schema.index({ orderId: 1, status: 1 }, { name: 'order_documents_order_status' });
export const OrderDocumentModel =
  (mongoose.models.OrderDocument as mongoose.Model<OrderDocumentRecord> | undefined) ??
  mongoose.model<OrderDocumentRecord>('OrderDocument', schema);
