/** Canonical key for matching bank references independent of case and separators. */
export function normalizeTopupReference(reference: string): string {
  return reference
    .trim()
    .toLocaleLowerCase('en-US')
    .replace(/[^a-z0-9]/g, '');
}
