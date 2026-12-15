import { z } from 'zod';
import type { LeadStage } from './models';

export const conversionInput = z
  .object({
    name: z.string().trim().min(1).max(160),
    mobile: z.string().trim().min(7).max(24),
    email: z.union([z.string().trim().email().max(254), z.literal('')]).optional(),
  })
  .strict();

export function canConvertLead(stage: LeadStage): stage is 'won' {
  return stage === 'won';
}
