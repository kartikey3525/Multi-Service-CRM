import mongoose, { Schema, Types } from 'mongoose';

export type LeadStage = 'new' | 'contacted' | 'qualified' | 'won' | 'lost';
export type ActivityType = 'note' | 'call' | 'email' | 'meeting' | 'status_change';
export type ReminderStatus = 'open' | 'completed';

export interface LeadRecord {
  _id: Types.ObjectId;
  partnerId: Types.ObjectId;
  customerId?: Types.ObjectId;
  ownerUserId?: Types.ObjectId;
  name: string;
  businessName: string;
  mobile: string;
  email?: string;
  source: string;
  stage: LeadStage;
  consentAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface ActivityRecord {
  _id: Types.ObjectId;
  partnerId: Types.ObjectId;
  leadId?: Types.ObjectId;
  customerId?: Types.ObjectId;
  type: ActivityType;
  body: string;
  actorUserId: Types.ObjectId;
  occurredAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface ReminderRecord {
  _id: Types.ObjectId;
  partnerId: Types.ObjectId;
  leadId?: Types.ObjectId;
  customerId?: Types.ObjectId;
  title: string;
  dueAt: Date;
  status: ReminderStatus;
  deliveryKey: string;
  completedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const leadSchema = new Schema<LeadRecord>(
  {
    partnerId: { type: Schema.Types.ObjectId, required: true, index: true },
    customerId: Schema.Types.ObjectId,
    ownerUserId: Schema.Types.ObjectId,
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 160 },
    businessName: { type: String, required: true, trim: true, maxlength: 160 },
    mobile: { type: String, required: true, trim: true, maxlength: 32 },
    email: { type: String, trim: true, lowercase: true, maxlength: 254 },
    source: { type: String, required: true, trim: true, maxlength: 80 },
    stage: {
      type: String,
      required: true,
      enum: ['new', 'contacted', 'qualified', 'won', 'lost'],
      default: 'new',
    },
    consentAt: Date,
  },
  { timestamps: true, collection: 'crm_leads' },
);
leadSchema.index(
  { partnerId: 1, stage: 1, updatedAt: -1 },
  { name: 'crm_leads_partner_stage_updated' },
);

const activitySchema = new Schema<ActivityRecord>(
  {
    partnerId: { type: Schema.Types.ObjectId, required: true, index: true },
    leadId: Schema.Types.ObjectId,
    customerId: Schema.Types.ObjectId,
    type: {
      type: String,
      required: true,
      enum: ['note', 'call', 'email', 'meeting', 'status_change'],
    },
    body: { type: String, required: true, trim: true, minlength: 1, maxlength: 4000 },
    actorUserId: { type: Schema.Types.ObjectId, required: true },
    occurredAt: { type: Date, required: true },
  },
  { timestamps: true, collection: 'crm_activities' },
);
activitySchema.index({ partnerId: 1, occurredAt: -1 }, { name: 'crm_activities_partner_occurred' });

const reminderSchema = new Schema<ReminderRecord>(
  {
    partnerId: { type: Schema.Types.ObjectId, required: true, index: true },
    leadId: Schema.Types.ObjectId,
    customerId: Schema.Types.ObjectId,
    title: { type: String, required: true, trim: true, minlength: 1, maxlength: 200 },
    dueAt: { type: Date, required: true },
    status: { type: String, required: true, enum: ['open', 'completed'], default: 'open' },
    deliveryKey: { type: String, required: true, trim: true, maxlength: 160 },
    completedAt: Date,
  },
  { timestamps: true, collection: 'crm_reminders' },
);
reminderSchema.index(
  { deliveryKey: 1 },
  { unique: true, name: 'crm_reminders_delivery_key_unique' },
);
reminderSchema.index(
  { partnerId: 1, dueAt: 1, status: 1 },
  { name: 'crm_reminders_partner_due_status' },
);

export const LeadModel =
  (mongoose.models.CrmLead as mongoose.Model<LeadRecord> | undefined) ??
  mongoose.model<LeadRecord>('CrmLead', leadSchema);
export const ActivityModel =
  (mongoose.models.CrmActivity as mongoose.Model<ActivityRecord> | undefined) ??
  mongoose.model<ActivityRecord>('CrmActivity', activitySchema);
export const ReminderModel =
  (mongoose.models.CrmReminder as mongoose.Model<ReminderRecord> | undefined) ??
  mongoose.model<ReminderRecord>('CrmReminder', reminderSchema);
