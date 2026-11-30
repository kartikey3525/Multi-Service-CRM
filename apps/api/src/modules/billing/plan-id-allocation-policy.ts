export type PlanIdEntitlementStatus = 'awaiting_payment' | 'policy_required';

/** Fail closed: a quota is not an allocation rule until its meaning is configured. */
export function planIdEntitlementStatus(
  quotaSnapshot: number | null,
  paymentRecorded: boolean,
): PlanIdEntitlementStatus {
  if (quotaSnapshot !== null && (!Number.isSafeInteger(quotaSnapshot) || quotaSnapshot < 0)) {
    throw new RangeError('Plan ID quota must be null or a non-negative safe integer.');
  }
  if (!paymentRecorded) return 'awaiting_payment';
  return 'policy_required';
}
