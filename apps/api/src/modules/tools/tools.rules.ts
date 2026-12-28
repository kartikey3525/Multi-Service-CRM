import { Money, calculateLineGst } from '@franchise-crm/shared';

export function parseInvoiceClientInput(input: unknown) {
  if (!input || typeof input !== 'object') throw new Error('Client is required.');
  const value = input as Record<string, unknown>;
  const name = String(value.name ?? '').trim();
  const businessName = String(value.businessName ?? '').trim();
  const mobile = String(value.mobile ?? '').trim();
  const state = String(value.state ?? '').trim();
  const email = String(value.email ?? '').trim();
  const gstin = String(value.gstin ?? '').trim();
  if (name.length < 2 || name.length > 120 || !businessName || businessName.length > 160)
    throw new Error('Invalid client.');
  if (!/^\+?[0-9]{10,15}$/.test(mobile) || state.length < 2 || state.length > 80)
    throw new Error('Invalid client.');
  if (email && !/^\S+@\S+\.\S+$/.test(email)) throw new Error('Invalid client.');
  if (gstin && !/^[A-Za-z0-9-]{5,30}$/.test(gstin)) throw new Error('Invalid client.');
  return { name, businessName, email: email || null, mobile, state, gstin: gstin || null };
}

export function parsePartnerInvoiceInput(input: unknown, sellerState: string, clientState: string) {
  if (!input || typeof input !== 'object') throw new Error('Invoice is required.');
  const value = input as Record<string, unknown>;
  const issueDate = String(value.issueDate ?? '');
  const date = new Date(`${issueDate}T12:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(issueDate) || Number.isNaN(date.getTime()))
    throw new Error('Invalid invoice date.');
  const rawLines = Array.isArray(value.lines) ? value.lines : [];
  if (!rawLines.length || rawLines.length > 50) throw new Error('Invoice lines are required.');
  const lines = rawLines.map((raw) => {
    if (!raw || typeof raw !== 'object') throw new Error('Invalid invoice line.');
    const line = raw as Record<string, unknown>;
    const description = String(line.description ?? '').trim();
    const quantity = Number(line.quantity);
    const unitAmountPaise = Number(line.unitAmountPaise);
    const gstRateBps = Number(line.gstRateBps);
    if (
      !description ||
      description.length > 240 ||
      !Number.isSafeInteger(quantity) ||
      quantity < 1 ||
      quantity > 1000
    )
      throw new Error('Invalid invoice line.');
    if (
      !Number.isSafeInteger(unitAmountPaise) ||
      unitAmountPaise < 0 ||
      !Number.isSafeInteger(gstRateBps) ||
      gstRateBps < 0 ||
      gstRateBps > 2800
    )
      throw new Error('Invalid invoice line.');
    Money.fromPaise(unitAmountPaise * quantity);
    return { description, quantity, unitAmountPaise, gstRateBps };
  });
  const breakdown = calculateLineGst(
    lines.map((line) => ({
      subtotal: Money.fromPaise(line.unitAmountPaise * line.quantity),
      rateBasisPoints: line.gstRateBps,
    })),
    sellerState.trim().toLowerCase() === clientState.trim().toLowerCase(),
  );
  return {
    issueDate,
    lines,
    subtotalPaise: breakdown.subtotal.paise,
    cgstPaise: breakdown.cgst.paise,
    sgstPaise: breakdown.sgst.paise,
    igstPaise: breakdown.igst.paise,
    totalPaise: breakdown.total.paise,
  };
}

export function financialYearFor(date: Date): string {
  const start = date.getUTCMonth() >= 3 ? date.getUTCFullYear() : date.getUTCFullYear() - 1;
  return `${start}-${String(start + 1).slice(-2)}`;
}
