import { Money } from '@franchise-crm/shared';

export function computePayoutTax(grossPaise: number, rateBps: number, thresholdPaise: number) {
  if (
    ![grossPaise, rateBps, thresholdPaise].every(Number.isSafeInteger) ||
    grossPaise <= 0 ||
    rateBps < 0 ||
    thresholdPaise < 0
  )
    throw new RangeError('INTEGER');
  const tdsPaise =
    grossPaise >= thresholdPaise ? Money.fromPaise(grossPaise).percent(rateBps).paise : 0;
  const netPaise = grossPaise - tdsPaise;
  if (!Number.isSafeInteger(tdsPaise) || !Number.isSafeInteger(netPaise) || netPaise < 0)
    throw new RangeError('INTEGER');
  return { grossPaise, tdsPaise, netPaise };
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
