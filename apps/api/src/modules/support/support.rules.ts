import { BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';

const categories = ['billing', 'order', 'technical', 'other'] as const;
export type TicketCategory = (typeof categories)[number];

export function parseTicketInput(input: unknown) {
  if (!input || typeof input !== 'object')
    throw new BadRequestException('Ticket input is invalid.');
  const value = input as Record<string, unknown>;
  const category = typeof value.category === 'string' ? value.category.trim() : '';
  const description = typeof value.description === 'string' ? value.description.trim() : '';
  const orderId =
    value.orderId === undefined || value.orderId === '' ? undefined : String(value.orderId);
  if (!categories.includes(category as TicketCategory))
    throw new BadRequestException('Ticket category is invalid.');
  if (description.length < 1 || description.length > 4000)
    throw new BadRequestException('Ticket description must contain 1-4,000 characters.');
  if (orderId && !Types.ObjectId.isValid(orderId))
    throw new BadRequestException('Ticket order link is invalid.');
  return { category: category as TicketCategory, description, ...(orderId ? { orderId } : {}) };
}
