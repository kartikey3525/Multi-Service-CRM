import type { CommissionEntryRecord } from './commission.models';

export function parseCommissionQuery(query: Record<string, unknown>) {
  const parsePositive = (value: unknown, fallback: number) => {
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
  };
  const page = parsePositive(query.page, 1);
  const pageSize = Math.min(100, parsePositive(query.pageSize, 25));
  const parseDate = (value: unknown) => {
    if (value === undefined || value === '') return undefined;
    const date = new Date(String(value));
    if (Number.isNaN(date.getTime())) throw new Error('Invalid commission date filter.');
    return date;
  };
  return { page, pageSize, from: parseDate(query.from), to: parseDate(query.to) };
}

export function toSafeCommissionItem(
  entry: Pick<CommissionEntryRecord, '_id' | 'orderId' | 'amountPaise' | 'createdAt'>,
  level: number,
) {
  const entryId = String(entry._id);
  const orderId = String(entry.orderId);
  return {
    entryReference: `commission-${entryId.slice(-7)}`,
    orderReference: `order-${orderId.slice(-7)}`,
    level,
    status: 'payable' as const,
    amountPaise: entry.amountPaise,
    createdAt: new Date(entry.createdAt).toISOString(),
  };
}
