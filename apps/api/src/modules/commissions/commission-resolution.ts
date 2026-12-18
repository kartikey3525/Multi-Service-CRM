import { Money } from '@franchise-crm/shared';

export type ResolutionRule = {
  id: string;
  serviceId?: string;
  planId?: string;
  partnerId?: string;
  tier?: string;
  priority?: number;
  validFrom: Date;
  validTo?: Date;
  createdAt: Date;
  version?: number;
  active: boolean;
  type?: 'flat' | 'percentage';
  rateBps?: number;
  flatPaise?: number;
};

type ResolutionContext = {
  serviceId: string;
  planId?: string;
  partnerId: string;
  tier?: string;
  at: Date;
};

function specificity(rule: ResolutionRule, context: ResolutionContext): number {
  if (rule.serviceId !== undefined && rule.serviceId !== context.serviceId) return -1;
  if (rule.planId !== undefined && rule.planId !== context.planId) return -1;
  if (rule.partnerId !== undefined && rule.partnerId !== context.partnerId) return -1;
  if (rule.tier !== undefined && rule.tier !== context.tier) return -1;
  const service = rule.serviceId === context.serviceId;
  const plan = rule.planId !== undefined && rule.planId === context.planId;
  const partner = rule.partnerId !== undefined && rule.partnerId === context.partnerId;
  const tier = rule.tier !== undefined && rule.tier === context.tier;
  if (service && plan && partner) return 8;
  if (service && plan && tier) return 7;
  if (service && plan) return 6;
  if (service && partner) return 5;
  if (service && tier) return 4;
  if (service) return 3;
  if (partner && tier) return 2;
  if (partner || tier) return 1;
  if (!rule.serviceId && !rule.planId && !rule.partnerId && !rule.tier) return 0;
  return -1;
}

export function resolveCommissionRule(
  rules: readonly ResolutionRule[],
  context: ResolutionContext,
) {
  const at = context.at.getTime();
  return rules
    .filter((rule) => {
      const score = specificity(rule, context);
      return (
        rule.active &&
        score >= 0 &&
        rule.validFrom.getTime() <= at &&
        (!rule.validTo || at < rule.validTo.getTime())
      );
    })
    .slice()
    .sort(
      (a, b) =>
        specificity(b, context) - specificity(a, context) ||
        (b.priority ?? 0) - (a.priority ?? 0) ||
        b.createdAt.getTime() - a.createdAt.getTime() ||
        a.id.localeCompare(b.id),
    )[0];
}

export function calculateResolvedCommissionPaise(
  sourcePaise: number,
  rateBps: number | undefined,
  type: 'flat' | 'percentage',
  flatPaise?: number,
) {
  const source = Money.fromPaise(sourcePaise);
  if (type === 'flat') return Money.fromPaise(flatPaise ?? Number.NaN).paise;
  if (rateBps === undefined) throw new RangeError('RATE_REQUIRED');
  return source.percent(rateBps).paise;
}
