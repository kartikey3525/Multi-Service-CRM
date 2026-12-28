import mongoose, { Schema, Types } from 'mongoose';

export interface InvoiceClientRecord {
  partnerId: Types.ObjectId;
  name: string;
  businessName: string;
  email?: string | null;
  mobile: string;
  state: string;
  gstin?: string | null;
  createdAt: Date;
  updatedAt: Date;
}
export interface ToolInvoiceLine {
  description: string;
  quantity: number;
  unitAmountPaise: number;
  gstRateBps: number;
}
export interface ToolInvoiceRecord {
  partnerId: Types.ObjectId;
  clientId: Types.ObjectId;
  number: string;
  financialYear: string;
  issueDate: string;
  lines: ToolInvoiceLine[];
  subtotalPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalPaise: number;
  createdAt: Date;
  updatedAt: Date;
}
export interface ToolInvoiceSequenceRecord {
  partnerId: Types.ObjectId;
  financialYear: string;
  nextValue: number;
}

const money = {
  validator: (v: number) => Number.isSafeInteger(v) && v >= 0,
  message: 'Money must be integer paise.',
};
const clientSchema = new Schema<InvoiceClientRecord>(
  {
    partnerId: { type: Schema.Types.ObjectId, required: true, index: true },
    name: { type: String, required: true, trim: true },
    businessName: { type: String, required: true, trim: true },
    email: { type: String, default: null },
    mobile: { type: String, required: true },
    state: { type: String, required: true, trim: true },
    gstin: { type: String, default: null },
  },
  { timestamps: true, collection: 'invoice_clients' },
);
clientSchema.index(
  { partnerId: 1, mobile: 1 },
  { unique: true, name: 'invoice_clients_partner_mobile_unique' },
);
const lineSchema = new Schema<ToolInvoiceLine>(
  {
    description: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    unitAmountPaise: { type: Number, required: true, validate: money },
    gstRateBps: { type: Number, required: true, min: 0, max: 2800 },
  },
  { _id: false },
);
const invoiceSchema = new Schema<ToolInvoiceRecord>(
  {
    partnerId: { type: Schema.Types.ObjectId, required: true, index: true },
    clientId: { type: Schema.Types.ObjectId, required: true },
    number: { type: String, required: true },
    financialYear: { type: String, required: true },
    issueDate: { type: String, required: true },
    lines: { type: [lineSchema], required: true },
    subtotalPaise: { type: Number, required: true, validate: money },
    cgstPaise: { type: Number, required: true, validate: money },
    sgstPaise: { type: Number, required: true, validate: money },
    igstPaise: { type: Number, required: true, validate: money },
    totalPaise: { type: Number, required: true, validate: money },
  },
  { timestamps: true, collection: 'tool_invoices' },
);
invoiceSchema.index(
  { partnerId: 1, number: 1 },
  { unique: true, name: 'tool_invoices_partner_number_unique' },
);
invoiceSchema.index({ partnerId: 1, createdAt: -1 }, { name: 'tool_invoices_partner_created' });
const sequenceSchema = new Schema<ToolInvoiceSequenceRecord>(
  {
    partnerId: { type: Schema.Types.ObjectId, required: true },
    financialYear: { type: String, required: true },
    nextValue: { type: Number, required: true, min: 1 },
  },
  { timestamps: true, collection: 'tool_invoice_sequences' },
);
sequenceSchema.index(
  { partnerId: 1, financialYear: 1 },
  { unique: true, name: 'tool_invoice_sequences_unique' },
);
export const InvoiceClientModel = mongoose.model('InvoiceClient', clientSchema);
export const ToolInvoiceModel = mongoose.model('ToolInvoice', invoiceSchema);
export const ToolInvoiceSequenceModel = mongoose.model('ToolInvoiceSequence', sequenceSchema);
