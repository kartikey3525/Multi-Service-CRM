import mongoose, { Schema, Types } from 'mongoose';

export type PlanIdEntitlementStatus = 'awaiting_payment' | 'policy_required';

export interface PlanIdEntitlementRecord {
  _id: Types.ObjectId;
  partnerId: Types.ObjectId;
  applicationId?: Types.ObjectId;
  invoiceId: Types.ObjectId;
  planId: Types.ObjectId;
  quotaSnapshot: number | null;
  status: PlanIdEntitlementStatus;
  createdAt: Date;
  updatedAt: Date;
}

const planIdEntitlementSchema = new Schema<PlanIdEntitlementRecord>(
  {
    partnerId: { type: Schema.Types.ObjectId, required: true },
    applicationId: Schema.Types.ObjectId,
    invoiceId: { type: Schema.Types.ObjectId, required: true },
    planId: { type: Schema.Types.ObjectId, required: true },
    quotaSnapshot: {
      type: Number,
      default: null,
      min: 0,
      validate: {
        validator: (value: number | null) =>
          value === null || (Number.isSafeInteger(value) && value >= 0),
        message: 'Plan ID quota must be null or a non-negative safe integer.',
      },
    },
    status: {
      type: String,
      enum: ['awaiting_payment', 'policy_required'],
      required: true,
    },
  },
  { timestamps: true, collection: 'plan_id_entitlements' },
);

planIdEntitlementSchema.index(
  { invoiceId: 1 },
  { unique: true, name: 'plan_id_entitlements_invoice_unique' },
);
planIdEntitlementSchema.index(
  { applicationId: 1 },
  { unique: true, sparse: true, name: 'plan_id_entitlements_application_unique' },
);
planIdEntitlementSchema.index(
  { partnerId: 1, status: 1, createdAt: -1 },
  { name: 'plan_id_entitlements_partner_status_created' },
);

export const PlanIdEntitlementModel =
  (mongoose.models.PlanIdEntitlement as mongoose.Model<PlanIdEntitlementRecord> | undefined) ??
  mongoose.model<PlanIdEntitlementRecord>('PlanIdEntitlement', planIdEntitlementSchema);
