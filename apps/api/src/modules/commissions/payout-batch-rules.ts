import { Money } from '@franchise-crm/shared';

export function computePayoutTax(grossPaise: number, rateBps: number, thresholdPaise: number) {
  if (
    ![grossPaise, rateBps, thresholdPaise].every(Number.isSafeInteger) ||
    grossPaise <= 0 ||
    rateBps < 0 ||
    thresholdPaise < 0
  )
    throw new RangeError('INTEGER');
  if (BigInt(grossPaise) * BigInt(rateBps) > BigInt(Number.MAX_SAFE_INTEGER))
    throw new RangeError('INTEGER');
  const tdsPaise =
    grossPaise >= thresholdPaise ? Money.fromPaise(grossPaise).percent(rateBps).paise : 0;
  const netPaise = grossPaise - tdsPaise;
  if (!Number.isSafeInteger(tdsPaise) || !Number.isSafeInteger(netPaise) || netPaise < 0)
    throw new RangeError('INTEGER');
  return { grossPaise, tdsPaise, netPaise };
}

export function financialYearBounds(at: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(at);
  const year = Number(parts.find((part) => part.type === 'year')?.value);
  const month = Number(parts.find((part) => part.type === 'month')?.value);
  const startYear = month >= 4 ? year : year - 1;
  return {
    name: `${startYear}-${startYear + 1}`,
    from: new Date(Date.UTC(startYear, 3, 1, -6, -30)),
    to: new Date(Date.UTC(startYear + 1, 3, 1, -6, -30)),
  };
}

export function computeAnnualTds(basisPaise: number, rateBps: number, thresholdPaise: number) {
  if (
    ![basisPaise, rateBps, thresholdPaise].every(Number.isSafeInteger) ||
    basisPaise < 0 ||
    rateBps < 0 ||
    thresholdPaise < 0
  )
    throw new RangeError('INTEGER');
  const duePaise =
    basisPaise > thresholdPaise ? Money.fromPaise(basisPaise).percent(rateBps).paise : 0;
  return { basisPaise, duePaise };
}

export function allocateTds(duePaise: number, alreadyAppliedPaise: number, payoutPaise: number) {
  const remainingPaise = Math.max(0, duePaise - alreadyAppliedPaise);
  const appliedPaise = Math.min(payoutPaise, remainingPaise);
  return { appliedPaise, shortfallPaise: remainingPaise - appliedPaise };
}

export function validateBankReference(value: unknown) {
  const reference = typeof value === 'string' ? value.trim() : '';
  if (!reference || reference.length > 120 || /[\r\n]/.test(reference))
    throw new RangeError('REFERENCE');
  return reference;
}

const csvValue = (value: unknown) => `"${String(value ?? '').replaceAll('"', '""')}"`;
export function payoutCsv(
  rows: Array<{
    reference: string;
    amountPaise: number;
    tdsPaise: number;
    netPaise: number;
    status: string;
  }>,
) {
  return (
    [
      'reference,amountPaise,tdsPaise,netPaise,status',
      ...rows.map((row) =>
        [row.reference, row.amountPaise, row.tdsPaise, row.netPaise, row.status]
          .map(csvValue)
          .join(','),
      ),
    ].join('\n') + '\n'
  );
}
