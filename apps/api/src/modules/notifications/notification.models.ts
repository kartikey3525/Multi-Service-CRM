import mongoose, { Schema, Types } from 'mongoose';
import type { NotificationType } from './notification.rules';

export interface NotificationRecord {
  _id: Types.ObjectId;
  partnerId: Types.ObjectId;
  type: NotificationType;
  title: string;
  body: string;
  metadata?: Record<string, string>;
  readAt?: Date;
  createdAt: Date;
}
export interface NotificationPreferenceRecord {
  _id: Types.ObjectId;
  partnerId: Types.ObjectId;
  type: NotificationType;
  emailEnabled: boolean;
  updatedAt: Date;
}
const notificationSchema = new Schema<NotificationRecord>(
  {
    partnerId: { type: Schema.Types.ObjectId, required: true },
    type: { type: String, enum: ['ticket', 'order', 'billing', 'system'], required: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    body: { type: String, required: true, trim: true, maxlength: 2000 },
    metadata: { type: Schema.Types.Mixed },
    readAt: Date,
    createdAt: { type: Date, required: true, default: Date.now },
  },
  { collection: 'notifications', strict: 'throw', timestamps: false },
);
notificationSchema.index({ partnerId: 1, createdAt: -1, _id: 1 });
const preferenceSchema = new Schema<NotificationPreferenceRecord>(
  {
    partnerId: { type: Schema.Types.ObjectId, required: true },
    type: { type: String, enum: ['ticket', 'order', 'billing', 'system'], required: true },
    emailEnabled: { type: Boolean, required: true },
    updatedAt: { type: Date, required: true, default: Date.now },
  },
  { collection: 'notification_preferences', strict: 'throw', timestamps: false },
);
preferenceSchema.index({ partnerId: 1, type: 1 }, { unique: true });
export const NotificationModel =
  (mongoose.models.Notification as mongoose.Model<NotificationRecord> | undefined) ??
  mongoose.model<NotificationRecord>('Notification', notificationSchema);
export const NotificationPreferenceModel =
  (mongoose.models.NotificationPreference as
    mongoose.Model<NotificationPreferenceRecord> | undefined) ??
  mongoose.model<NotificationPreferenceRecord>('NotificationPreference', preferenceSchema);
