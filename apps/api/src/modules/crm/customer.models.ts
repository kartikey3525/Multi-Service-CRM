import mongoose, { Schema, Types } from 'mongoose';

export interface CustomerRecord {
  _id: Types.ObjectId;
  partnerId: Types.ObjectId;
  sourceLeadId?: Types.ObjectId;
  fullName: string;
  mobile: string;
  email?: string;
  consent: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface CustomerBusinessRecord {
  _id: Types.ObjectId;
  customerId: Types.ObjectId;
  partnerId: Types.ObjectId;
  legalName: string;
  gstin: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface CustomerNoteRecord {
  _id: Types.ObjectId;
  customerId: Types.ObjectId;
  partnerId: Types.ObjectId;
  body: string;
  authorUserId: Types.ObjectId;
  createdAt: Date;
}

const customerSchema = new Schema<CustomerRecord>(
  {
    partnerId: { type: Schema.Types.ObjectId, required: true, index: true },
    sourceLeadId: Schema.Types.ObjectId,
    fullName: { type: String, required: true, trim: true, minlength: 1, maxlength: 160 },
    mobile: { type: String, required: true, trim: true, maxlength: 24 },
    email: { type: String, trim: true, lowercase: true, maxlength: 254 },
    consent: { type: Boolean, required: true },
  },
  { timestamps: true, collection: 'crm_customers' },
);
customerSchema.index(
  { partnerId: 1, createdAt: -1, _id: -1 },
  { name: 'crm_customers_partner_created' },
);
customerSchema.index(
  { sourceLeadId: 1 },
  { unique: true, sparse: true, name: 'crm_customers_source_lead_unique' },
);

const businessSchema = new Schema<CustomerBusinessRecord>(
  {
    customerId: { type: Schema.Types.ObjectId, required: true },
    partnerId: { type: Schema.Types.ObjectId, required: true, index: true },
    legalName: { type: String, required: true, trim: true, minlength: 1, maxlength: 160 },
    gstin: {
      type: String,
      required: true,
      set: (value: string) => value.trim().toUpperCase(),
      match: /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/,
    },
  },
  { timestamps: true, collection: 'crm_customer_businesses' },
);
businessSchema.index(
  { customerId: 1, gstin: 1 },
  { unique: true, name: 'crm_customer_business_gstin_unique' },
);
businessSchema.index(
  { partnerId: 1, customerId: 1 },
  { name: 'crm_customer_business_partner_customer' },
);

const noteSchema = new Schema<CustomerNoteRecord>(
  {
    customerId: { type: Schema.Types.ObjectId, required: true },
    partnerId: { type: Schema.Types.ObjectId, required: true, index: true },
    body: { type: String, required: true, trim: true, minlength: 1, maxlength: 4000 },
    authorUserId: { type: Schema.Types.ObjectId, required: true },
    createdAt: { type: Date, required: true, default: Date.now },
  },
  { collection: 'crm_customer_notes', versionKey: false, timestamps: false },
);
noteSchema.index(
  { customerId: 1, createdAt: -1, _id: -1 },
  { name: 'crm_customer_notes_customer_created' },
);

export const CustomerModel =
  (mongoose.models.CrmCustomer as mongoose.Model<CustomerRecord> | undefined) ??
  mongoose.model<CustomerRecord>('CrmCustomer', customerSchema);
export const CustomerBusinessModel =
  (mongoose.models.CrmCustomerBusiness as mongoose.Model<CustomerBusinessRecord> | undefined) ??
  mongoose.model<CustomerBusinessRecord>('CrmCustomerBusiness', businessSchema);
export const CustomerNoteModel =
  (mongoose.models.CrmCustomerNote as mongoose.Model<CustomerNoteRecord> | undefined) ??
  mongoose.model<CustomerNoteRecord>('CrmCustomerNote', noteSchema);
