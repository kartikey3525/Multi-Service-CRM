export const DEFAULT_PARTNER_SEATS = 5;

export function seatLimit(input: unknown): number {
  if (!Number.isSafeInteger(input) || (input as number) < 1 || (input as number) > 1000)
    throw new Error('Seat limit must be a whole number between 1 and 1000.');
  return input as number;
}

export function kycReminderBucket(
  expiresAt: Date,
  now = new Date(),
): '30d' | '7d' | 'expiry' | null {
  const start = new Date(now);
  start.setUTCHours(0, 0, 0, 0);
  const expiry = new Date(expiresAt);
  expiry.setUTCHours(0, 0, 0, 0);
  const days = Math.round((expiry.getTime() - start.getTime()) / 86_400_000);
  if (days === 30) return '30d';
  if (days === 7) return '7d';
  if (days === 0) return 'expiry';
  return null;
}
