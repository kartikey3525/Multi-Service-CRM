export const contentTypes = ['lesson'] as const;
export const contentStatuses = ['draft', 'published'] as const;
export function parseContentInput(input: unknown) {
  if (!input || typeof input !== 'object') throw new Error('Content is required.');
  const value = input as Record<string, unknown>;
  const title = String(value.title ?? '').trim();
  const body = String(value.body ?? '').trim();
  const type = value.type ?? 'lesson';
  const audience = String(value.audience ?? 'all').trim();
  const status = String(value.status ?? 'draft');
  if (
    !title ||
    title.length > 200 ||
    !body ||
    body.length > 10000 ||
    !contentTypes.includes(type as 'lesson') ||
    !['all', 'partner'].includes(audience) ||
    !contentStatuses.includes(status as 'draft' | 'published')
  )
    throw new Error('Invalid content.');
  return {
    title,
    body,
    type: 'lesson' as const,
    audience: audience as 'all' | 'partner',
    status: status as 'draft' | 'published',
  };
}
