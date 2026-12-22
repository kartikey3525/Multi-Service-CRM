import mongoose, { Schema, Types } from 'mongoose';
import type { TicketCategory } from './support.rules';

export interface TicketRecord {
  _id: Types.ObjectId;
  partnerId: Types.ObjectId;
  createdBy: Types.ObjectId;
  category: TicketCategory;
  description: string;
  orderId?: Types.ObjectId;
  status: 'open';
  createdAt: Date;
  updatedAt: Date;
}

const ticketSchema = new Schema<TicketRecord>(
  {
    partnerId: { type: Schema.Types.ObjectId, required: true },
    createdBy: { type: Schema.Types.ObjectId, required: true },
    category: { type: String, enum: ['billing', 'order', 'technical', 'other'], required: true },
    description: { type: String, required: true, trim: true, maxlength: 4000 },
    orderId: Schema.Types.ObjectId,
    status: { type: String, enum: ['open'], required: true, default: 'open' },
  },
  { collection: 'support_tickets', timestamps: true, strict: 'throw' },
);
ticketSchema.index(
  { partnerId: 1, createdAt: -1, _id: 1 },
  { name: 'support_tickets_partner_created' },
);

export const TicketModel =
  (mongoose.models.SupportTicket as mongoose.Model<TicketRecord> | undefined) ??
  mongoose.model<TicketRecord>('SupportTicket', ticketSchema);
