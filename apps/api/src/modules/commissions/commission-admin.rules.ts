import { Money } from '@franchise-crm/shared';
import { z } from 'zod';
import { calculateCommissionPaise } from './commission-engine';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Object ID is invalid.');
const base = z
  .object({
    type: z.enum(['flat', 'percentage']),
    serviceId: objectId.optional(),
    planId: objectId.optional(),
    partnerId: objectId.optional(),
    tier: z.enum(['master_distributor', 'distributor', 'retailer']).optional(),
    priority: z.number().int().min(0).max(1_000_000),
    effectiveFrom: z.string().datetime(),
    effectiveTo: z.string().datetime().optional(),
  })
  .strict();

export function parseCommissionRuleInput(value: unknown) {
  const input = base
    .extend({
      rateBps: z.number().int().min(0).max(100_000).optional(),
      flatPaise: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
    })
    .parse(value);
  if (input.type === 'percentage' && input.rateBps === undefined) throw new Error('RATE_REQUIRED');
  if (input.type === 'flat' && input.flatPaise === undefined) throw new Error('FLAT_REQUIRED');
  if (input.type === 'percentage' && input.flatPaise !== undefined)
    throw new Error('FLAT_NOT_ALLOWED');
  if (input.type === 'flat' && input.rateBps !== undefined) throw new Error('RATE_NOT_ALLOWED');
  const from = new Date(input.effectiveFrom);
  const to = input.effectiveTo ? new Date(input.effectiveTo) : undefined;
  if (to && to <= from) throw new Error('DATE_RANGE_INVALID');
  if (input.flatPaise !== undefined) Money.fromPaise(input.flatPaise);
  return { ...input, effectiveFrom: from, ...(to ? { effectiveTo: to } : {}) };
}

export function calculateCommissionPreview(input: {
  type: 'flat' | 'percentage';
  amountPaise: number;
  rateBps?: number;
  flatPaise?: number;
}) {
  Money.fromPaise(input.amountPaise);
  if (input.type === 'percentage') {
    if (input.rateBps === undefined) throw new Error('RATE_REQUIRED');
    return {
      amountPaise: calculateCommissionPaise(input.amountPaise, input.rateBps),
      rateBps: input.rateBps,
    };
  }
  if (input.flatPaise === undefined) throw new Error('FLAT_REQUIRED');
  Money.fromPaise(input.flatPaise);
  return { amountPaise: input.flatPaise, flatPaise: input.flatPaise };
}
