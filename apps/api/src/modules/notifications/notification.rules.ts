export const notificationTypes = ['ticket', 'order', 'billing', 'system'] as const;
export type NotificationType = (typeof notificationTypes)[number];

export function parseNotificationQuery(input: Record<string, unknown>) {
  const page = Number(input.page ?? 1);
  const pageSize = Number(input.pageSize ?? 25);
  if (!Number.isSafeInteger(page) || page < 1) throw new Error('Invalid page.');
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100)
    throw new Error('Invalid pageSize.');
  return { page, pageSize };
}

export function parsePreference(input: unknown) {
  if (!input || typeof input !== 'object') throw new Error('Preference is required.');
  const value = input as Record<string, unknown>;
  if (!notificationTypes.includes(value.type as NotificationType)) throw new Error('Unknown type.');
  if (typeof value.emailEnabled !== 'boolean') throw new Error('emailEnabled must be boolean.');
  return { type: value.type as NotificationType, emailEnabled: value.emailEnabled };
}
