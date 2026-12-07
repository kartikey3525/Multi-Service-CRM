export interface CommissionRuleCandidate {
  id: string;
  serviceId?: string;
  partnerId?: string;
  tier?: string;
  approvedAt?: Date;
  effectiveFrom: Date;
  effectiveTo?: Date;
  rateBps?: number;
  flatPaise?: number;
  version: number;
  active: boolean;
}

function specificity(
  rule: CommissionRuleCandidate,
  input: { serviceId: string; partnerId: string; tier?: string },
) {
  if (rule.serviceId === input.serviceId && rule.partnerId === input.partnerId) return 5;
  if (rule.serviceId === input.serviceId && rule.tier && rule.tier === input.tier) return 4;
  if (rule.serviceId === input.serviceId) return 3;
  if (rule.partnerId === input.partnerId) return 2;
  if (!rule.serviceId && !rule.partnerId && !rule.tier) return 1;
  return 0;
}

export function chooseCommissionRule(
  rules: CommissionRuleCandidate[],
  input: { serviceId: string; partnerId: string; tier?: string; at: Date },
) {
  return rules
    .filter((rule) => {
      const at = input.at.getTime();
      return (
        rule.active &&
        specificity(rule, input) > 0 &&
        rule.effectiveFrom.getTime() <= at &&
        (!rule.effectiveTo || rule.effectiveTo.getTime() > at)
      );
    })
    .sort(
      (a, b) =>
        specificity(b, input) - specificity(a, input) ||
        b.effectiveFrom.getTime() - a.effectiveFrom.getTime() ||
        a.id.localeCompare(b.id),
    )[0];
}

export function calculateCommissionPaise(sourcePaise: number, rateBps: number) {
  if (
    !Number.isSafeInteger(sourcePaise) ||
    sourcePaise < 0 ||
    !Number.isSafeInteger(rateBps) ||
    rateBps < 0
  )
    throw new Error('ORDER_COMMISSION_INVALID');
  const result = (BigInt(sourcePaise) * BigInt(rateBps)) / 10000n;
  if (result > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('ORDER_COMMISSION_OVERFLOW');
  return Number(result);
}
