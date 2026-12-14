import mongoose, { Schema, Types } from 'mongoose';
import type { ServiceFormField } from '@franchise-crm/shared';

export interface ServiceCategoryRecord {
  _id: Types.ObjectId;
  key: string;
  name: string;
  active: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
}

const categorySchema = new Schema<ServiceCategoryRecord>(
  {
    key: { type: String, required: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    active: { type: Boolean, required: true, default: true },
    sortOrder: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
  },
  { timestamps: true, collection: 'service_categories' },
);
categorySchema.index({ key: 1 }, { unique: true, name: 'service_categories_key_unique' });
categorySchema.index(
  { active: 1, sortOrder: 1, key: 1 },
  { name: 'service_categories_public_order' },
);

export const ServiceCategoryModel =
  (mongoose.models.ServiceCategory as mongoose.Model<ServiceCategoryRecord> | undefined) ??
  mongoose.model<ServiceCategoryRecord>('ServiceCategory', categorySchema);

export interface CatalogueServiceRecord {
  _id: Types.ObjectId;
  key: string;
  name: string;
  category: string;
  description: string;
  basePricePaise: number | null;
  costPaise: number | null;
  gstRateBps: number;
  requiredDocuments: string[];
  turnaroundHours: number | null;
  active: boolean;
  needsReview: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const integerPaise = {
  validator: (value: number | null) =>
    value === null || (Number.isSafeInteger(value) && value >= 0),
  message: 'Money must be a non-negative safe integer number of paise.',
};

const serviceSchema = new Schema<CatalogueServiceRecord>(
  {
    key: { type: String, required: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    category: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, default: '', maxlength: 1000 },
    basePricePaise: { type: Number, default: null, min: 0, validate: integerPaise },
    costPaise: { type: Number, default: null, min: 0, validate: integerPaise },
    gstRateBps: {
      type: Number,
      required: true,
      min: 0,
      max: 10_000,
      validate: Number.isSafeInteger,
    },
    requiredDocuments: { type: [String], required: true, default: [] },
    turnaroundHours: {
      type: Number,
      default: null,
      min: 1,
      max: 8760,
      validate: (value: number | null) => value === null || Number.isSafeInteger(value),
    },
    active: { type: Boolean, required: true, default: true },
    needsReview: { type: Boolean, required: true, default: false },
  },
  { timestamps: true, collection: 'services' },
);
serviceSchema.index({ key: 1 }, { unique: true, name: 'services_key_unique' });
serviceSchema.index({ active: 1, category: 1, key: 1 }, { name: 'services_public_catalogue' });
serviceSchema.pre('validate', function validateCost() {
  if (
    this.basePricePaise !== null &&
    this.costPaise !== null &&
    this.costPaise > this.basePricePaise
  )
    this.invalidate('costPaise', 'Internal cost cannot exceed the configured customer price.');
});

export const CatalogueServiceModel =
  (mongoose.models.CatalogueService as mongoose.Model<CatalogueServiceRecord> | undefined) ??
  mongoose.model<CatalogueServiceRecord>('CatalogueService', serviceSchema);

export interface ServiceFormVersionRecord {
  version: number;
  fields: ServiceFormField[];
  published?: boolean;
  createdAt: Date;
}

export interface ServiceFormRecord {
  _id: Types.ObjectId;
  serviceId: Types.ObjectId;
  latestVersion: number;
  versions: ServiceFormVersionRecord[];
  createdAt: Date;
  updatedAt: Date;
}

const serviceFormFieldSchema = new Schema<ServiceFormField>(
  {
    key: { type: String, required: true, trim: true, maxlength: 40 },
    label: { type: String, required: true, trim: true, maxlength: 120 },
    type: {
      type: String,
      enum: ['text', 'textarea', 'number', 'email', 'phone', 'date', 'select', 'checkbox'],
      required: true,
    },
    required: { type: Boolean, required: true },
    options: { type: [String], default: undefined },
  },
  { _id: false, strict: 'throw' },
);
const serviceFormVersionSchema = new Schema<ServiceFormVersionRecord>(
  {
    version: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    fields: { type: [serviceFormFieldSchema], required: true },
    published: { type: Boolean, required: true, default: false },
    createdAt: { type: Date, required: true },
  },
  { _id: false, strict: 'throw' },
);
const serviceFormSchema = new Schema<ServiceFormRecord>(
  {
    serviceId: { type: Schema.Types.ObjectId, required: true },
    latestVersion: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    versions: { type: [serviceFormVersionSchema], required: true },
  },
  { timestamps: true, collection: 'form_versions' },
);
serviceFormSchema.index({ serviceId: 1 }, { unique: true, name: 'form_versions_service_unique' });

export const ServiceFormModel =
  (mongoose.models.ServiceForm as mongoose.Model<ServiceFormRecord> | undefined) ??
  mongoose.model<ServiceFormRecord>('ServiceForm', serviceFormSchema);

export interface ServicePricingRecord {
  _id: Types.ObjectId;
  serviceId: Types.ObjectId;
  revision: number;
  pricePaise: number;
  gstRateBps: number;
  taxTreatmentCode: string;
  effectiveFrom: Date;
  pricingApproved: boolean;
  approvedBy: Types.ObjectId | null;
  approvedAt: Date | null;
  approvedFormVersion: number | null;
  formApprovedBy: Types.ObjectId | null;
  formApprovedAt: Date | null;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const servicePricingSchema = new Schema<ServicePricingRecord>(
  {
    serviceId: { type: Schema.Types.ObjectId, required: true },
    revision: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    pricePaise: { type: Number, required: true, min: 0, validate: integerPaise },
    gstRateBps: {
      type: Number,
      required: true,
      min: 0,
      max: 10_000,
      validate: Number.isSafeInteger,
    },
    taxTreatmentCode: {
      type: String,
      required: true,
      trim: true,
      match: /^[A-Z][A-Z0-9_-]{1,79}$/,
    },
    effectiveFrom: { type: Date, required: true },
    pricingApproved: { type: Boolean, required: true, default: false },
    approvedBy: { type: Schema.Types.ObjectId, default: null },
    approvedAt: { type: Date, default: null },
    approvedFormVersion: {
      type: Number,
      default: null,
      min: 1,
      validate: (value: number | null) => value === null || Number.isSafeInteger(value),
    },
    formApprovedBy: { type: Schema.Types.ObjectId, default: null },
    formApprovedAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, required: true },
  },
  { timestamps: true, collection: 'service_pricing_settings', strict: 'throw' },
);
servicePricingSchema.index(
  { serviceId: 1, revision: 1 },
  { unique: true, name: 'service_pricing_revision_unique' },
);
servicePricingSchema.index(
  { serviceId: 1, pricingApproved: 1, effectiveFrom: -1, revision: -1 },
  { name: 'service_pricing_current_approved' },
);

export const ServicePricingModel =
  (mongoose.models.ServicePricing as mongoose.Model<ServicePricingRecord> | undefined) ??
  mongoose.model<ServicePricingRecord>('ServicePricing', servicePricingSchema);
