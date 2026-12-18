export function availableCommissionPaise(credits: number[], committedRequests: number[]) {
  const values = [...credits, ...committedRequests];
  if (!values.every((value) => Number.isSafeInteger(value) && value >= 0))
    throw new RangeError('PAYOUT_AMOUNT_INTEGER');
  const earned = credits.reduce((sum, value) => sum + value, 0);
  const committed = committedRequests.reduce((sum, value) => sum + value, 0);
  if (!Number.isSafeInteger(earned) || !Number.isSafeInteger(committed))
    throw new RangeError('PAYOUT_AMOUNT_INTEGER');
  return Math.max(0, earned - committed);
}

export function validatePayoutAmount(
  amountPaise: number,
  minimumPaise: number,
  availablePaise: number,
) {
  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0)
    throw new RangeError('PAYOUT_AMOUNT_INTEGER');
  if (!Number.isSafeInteger(minimumPaise) || minimumPaise <= 0)
    throw new Error('PAYOUTS_NOT_ENABLED');
  if (amountPaise < minimumPaise) throw new RangeError('PAYOUT_AMOUNT_MINIMUM');
  if (amountPaise > availablePaise) throw new RangeError('PAYOUT_AMOUNT_BALANCE');
}
