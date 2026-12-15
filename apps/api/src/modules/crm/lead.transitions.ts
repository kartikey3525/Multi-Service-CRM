import type { LeadStage } from './models';

const transitions: Record<LeadStage, LeadStage[]> = {
  new: ['contacted', 'lost'],
  contacted: ['qualified', 'lost'],
  qualified: ['won', 'lost'],
  won: [],
  lost: [],
};

export function canTransitionLead(from: LeadStage, to: LeadStage): boolean {
  return transitions[from]?.includes(to) ?? false;
}

export function normalizeLeadSearch(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLocaleLowerCase('en-IN') : '';
}
