export function parseCompanySettings(input: unknown) {
  if (!input || typeof input !== 'object') throw new Error('Settings are required.');
  const value = input as Record<string, unknown>;
  const companyName = String(value.companyName ?? '').trim();
  const address = String(value.address ?? '').trim();
  const gstin = String(value.gstin ?? '')
    .trim()
    .toUpperCase();
  if (
    !companyName ||
    companyName.length > 200 ||
    !address ||
    address.length > 500 ||
    !/^[0-9A-Z]{15}$/.test(gstin)
  )
    throw new Error('Invalid company settings.');
  return { companyName, address, gstin };
}
