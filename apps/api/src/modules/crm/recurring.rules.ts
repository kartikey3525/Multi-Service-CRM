export type RecurringCadence = 'monthly' | 'quarterly' | 'annual';

export function normalizeCadence(value: unknown): RecurringCadence | null {
  if (typeof value !== 'string') return null;
  const cadence = value.trim().toLowerCase();
  return cadence === 'monthly' || cadence === 'quarterly' || cadence === 'annual' ? cadence : null;
}

export function parseFutureRecurringDate(value: unknown, now = new Date()): Date | null {
  if (typeof value !== 'string') return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || date.getTime() <= now.getTime()) return null;
  return date;
}
