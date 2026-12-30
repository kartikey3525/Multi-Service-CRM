import { Money, splitGst } from '@franchise-crm/shared';

const validStateCodes = new Set([
  ...Array.from({ length: 38 }, (_, index) => String(index + 1).padStart(2, '0')),
  '97',
]);
const stateNames = new Map([
  ['JAMMU AND KASHMIR', '01'],
  ['HIMACHAL PRADESH', '02'],
  ['PUNJAB', '03'],
  ['CHANDIGARH', '04'],
  ['UTTARAKHAND', '05'],
  ['HARYANA', '06'],
  ['DELHI', '07'],
  ['RAJASTHAN', '08'],
  ['UTTAR PRADESH', '09'],
  ['BIHAR', '10'],
  ['SIKKIM', '11'],
  ['ARUNACHAL PRADESH', '12'],
  ['NAGALAND', '13'],
  ['MANIPUR', '14'],
  ['MIZORAM', '15'],
  ['TRIPURA', '16'],
  ['MEGHALAYA', '17'],
  ['ASSAM', '18'],
  ['WEST BENGAL', '19'],
  ['JHARKHAND', '20'],
  ['ODISHA', '21'],
  ['CHHATTISGARH', '22'],
  ['MADHYA PRADESH', '23'],
  ['GUJARAT', '24'],
  ['DAMAN AND DIU', '25'],
  ['DADRA AND NAGAR HAVELI', '26'],
  ['MAHARASHTRA', '27'],
  ['ANDHRA PRADESH', '28'],
  ['KARNATAKA', '29'],
  ['GOA', '30'],
  ['LAKSHADWEEP', '31'],
  ['KERALA', '32'],
  ['TAMIL NADU', '33'],
  ['PUDUCHERRY', '34'],
  ['ANDAMAN AND NICOBAR ISLANDS', '35'],
  ['TELANGANA', '36'],
  ['ANDHRA PRADESH (NEW)', '37'],
  ['LADAKH', '38'],
  ['OTHER TERRITORY', '97'],
]);
const gstinPattern = /^([0-9]{2})[A-Z]{5}[0-9]{4}[A-Z][0-9]Z[A-Z0-9]$/;

export type GstSnapshot = {
  taxablePaise: number;
  gstRateBp: number;
  taxPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalPaise: number;
  supplierStateCode: string;
  recipientStateCode: string;
  taxType: 'intra_state' | 'inter_state';
};

export function stateCodeFromGstin(gstin: string): string {
  const normalized = gstin.trim().toUpperCase();
  const match = gstinPattern.exec(normalized);
  const stateCode = match?.[1];
  if (!stateCode || !validStateCodes.has(stateCode)) throw new Error('A valid GSTIN is required.');
  return stateCode;
}

export function resolveGstSnapshot(
  taxablePaise: number,
  gstRateBp: number | undefined,
  supplierGstin: string | undefined,
  recipientGstin: string | undefined,
  recipientAddressState?: string,
): GstSnapshot {
  if (!Number.isSafeInteger(taxablePaise) || taxablePaise < 0)
    throw new Error('Taxable amount must be integer paise.');
  if (gstRateBp === undefined || !Number.isSafeInteger(gstRateBp) || gstRateBp < 0)
    throw new Error('A GST rate is required.');
  const supplierStateCode = stateCodeFromGstin(supplierGstin ?? '');
  const recipientStateCode = recipientGstin
    ? stateCodeFromGstin(recipientGstin)
    : stateCodeFromAddress(recipientAddressState);
  const breakdown = splitGst(
    Money.fromPaise(taxablePaise),
    gstRateBp,
    supplierStateCode === recipientStateCode,
  );
  return {
    taxablePaise,
    gstRateBp,
    taxPaise: breakdown.total.paise - taxablePaise,
    cgstPaise: breakdown.cgst.paise,
    sgstPaise: breakdown.sgst.paise,
    igstPaise: breakdown.igst.paise,
    totalPaise: breakdown.total.paise,
    supplierStateCode,
    recipientStateCode,
    taxType: supplierStateCode === recipientStateCode ? 'intra_state' : 'inter_state',
  };
}

function stateCodeFromAddress(state: string | undefined): string {
  const normalized = state?.trim().toUpperCase();
  const stateCode =
    normalized && (validStateCodes.has(normalized) ? normalized : stateNames.get(normalized));
  if (!stateCode) throw new Error('A valid recipient state is required.');
  return stateCode;
}
