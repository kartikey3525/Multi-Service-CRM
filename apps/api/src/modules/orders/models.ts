import mongoose, { Schema, Types } from 'mongoose';

export interface OrderRecord {
  _id: Types.ObjectId;
  partnerId: Types.ObjectId;
  idempotencyKey: string;
  requestHash: string;
  serviceId: Types.ObjectId;
  serviceSnapshot: { key: string; name: string; category: string };
  customer: { name: string; email?: string; mobile?: string };
  customerId?: Types.ObjectId;
  formSnapshot: {
    version: number;
    fields: unknown[];
    answers: Record<string, string | number | boolean>;
  };
  pricingRevision: number;
  taxablePaise?: number | null;
  gstRateBp?: number | null;
  taxPaise?: number | null;
  cgstPaise?: number | null;
  sgstPaise?: number | null;
  igstPaise?: number | null;
  supplierStateCode?: string;
  recipientStateCode?: string;
  taxType?: 'intra_state' | 'inter_state';
  totalPaise: number | null;
  approvedAt?: Date;
  status:
    | 'draft'
    | 'cancelled'
    | 'submitted'
    | 'assigned'
    | 'in_process'
    | 'query'
    | 'completed'
    | 'rejected';
  assignedTo?: Types.ObjectId;
  slaStartedAt?: Date;
  queryAt?: Date;
  queryDueAt?: Date;
  queryReason?: string;
  slaPausedAt?: Date;
  slaResumedAt?: Date;
  completedAt?: Date;
  rejectionReason?: string;
  rejectedAt?: Date;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const integerPaise = {
  validator: (value: number | null) =>
    value === null || (Number.isSafeInteger(value) && value >= 0),
  message: 'Money must be a non-negative safe integer number of paise.',
};

const orderSchema = new Schema<OrderRecord>(
  {
    partnerId: { type: Schema.Types.ObjectId, required: true },
    idempotencyKey: { type: String, required: true, trim: true, maxlength: 120 },
    requestHash: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
    serviceId: { type: Schema.Types.ObjectId, required: true },
    serviceSnapshot: {
      key: { type: String, required: true },
      name: { type: String, required: true },
      category: { type: String, required: true },
    },
    customer: {
      name: { type: String, required: true, trim: true },
      email: { type: String, trim: true, lowercase: true, default: undefined },
      mobile: { type: String, trim: true },
    },
    customerId: Schema.Types.ObjectId,
    formSnapshot: {
      version: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
      fields: { type: [Schema.Types.Mixed], required: true },
      answers: { type: Schema.Types.Mixed, required: true },
    },
    pricingRevision: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    taxablePaise: { type: Number, default: null, validate: integerPaise },
    gstRateBp: { type: Number, default: null, min: 0, validate: integerPaise },
    taxPaise: { type: Number, default: null, validate: integerPaise },
    cgstPaise: { type: Number, default: null, validate: integerPaise },
    sgstPaise: { type: Number, default: null, validate: integerPaise },
    igstPaise: { type: Number, default: null, validate: integerPaise },
    supplierStateCode: { type: String, match: /^\d{2}$/ },
    recipientStateCode: { type: String, match: /^\d{2}$/ },
    taxType: { type: String, enum: ['intra_state', 'inter_state'] },
    totalPaise: {
      type: Schema.Types.Mixed,
      default: null,
      validate: (value: unknown) =>
        value === null || (typeof value === 'number' && Number.isSafeInteger(value) && value > 0),
    },
    approvedAt: Date,
    status: {
      type: String,
      required: true,
      enum: [
        'draft',
        'cancelled',
        'submitted',
        'assigned',
        'in_process',
        'query',
        'completed',
        'rejected',
      ],
    },
    assignedTo: Schema.Types.ObjectId,
    slaStartedAt: Date,
    queryAt: Date,
    queryDueAt: Date,
    queryReason: { type: String, trim: true, maxlength: 300 },
    slaPausedAt: Date,
    slaResumedAt: Date,
    completedAt: Date,
    rejectionReason: { type: String, trim: true, maxlength: 500 },
    rejectedAt: Date,
    createdBy: { type: Schema.Types.ObjectId, required: true },
  },
  { timestamps: true, collection: 'orders', strict: 'throw' },
);
orderSchema.index(
  { partnerId: 1, idempotencyKey: 1 },
  { unique: true, name: 'orders_partner_idempotency_unique' },
);
orderSchema.index({ partnerId: 1, createdAt: -1, _id: -1 }, { name: 'orders_partner_created' });

export const OrderModel =
  (mongoose.models.Order as mongoose.Model<OrderRecord> | undefined) ??
  mongoose.model<OrderRecord>('Order', orderSchema, 'orders');

export interface OrderEventRecord {
  orderId: Types.ObjectId;
  partnerId: Types.ObjectId;
  event:
    | 'draft_created'
    | 'draft_cancelled'
    | 'draft_submitted'
    | 'order_started'
    | 'order_query'
    | 'order_resumed'
    | 'order_completed'
    | 'order_rejected'
    | 'order_assigned'
    | 'status_link_issued';
  reason?: string;
  actorUserId: Types.ObjectId;
  createdAt: Date;
}

const orderEventSchema = new Schema<OrderEventRecord>(
  {
    orderId: { type: Schema.Types.ObjectId, required: true },
    partnerId: { type: Schema.Types.ObjectId, required: true },
    event: {
      type: String,
      required: true,
      enum: [
        'draft_created',
        'draft_cancelled',
        'draft_submitted',
        'order_assigned',
        'order_started',
        'order_query',
        'order_resumed',
        'order_completed',
        'order_rejected',
        'status_link_issued',
      ],
    },
    reason: { type: String, maxlength: 300 },
    actorUserId: { type: Schema.Types.ObjectId, required: true },
    createdAt: { type: Date, required: true, default: Date.now },
  },
  { collection: 'order_events', strict: 'throw', versionKey: false, timestamps: false },
);
orderEventSchema.index({ orderId: 1, createdAt: 1 }, { name: 'order_events_order_created' });

const immutableConnection = mongoose.connection.useDb(
  process.env.MONGODB_IMMUTABLE_DATABASE ?? 'crm_immutable',
  { useCache: true },
);

export const OrderEventModel =
  (immutableConnection.models.OrderEvent as mongoose.Model<OrderEventRecord> | undefined) ??
  immutableConnection.model<OrderEventRecord>('OrderEvent', orderEventSchema, 'order_events');
