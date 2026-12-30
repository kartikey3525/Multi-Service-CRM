export type AnnualCommissionRow = {
  amountPaise: number;
  direction?: 'credit' | 'debit' | 'reversal';
};

export function financialYearRange(yearValue: unknown) {
  const year = Number(yearValue);
  if (!Number.isSafeInteger(year) || year < 2000 || year > 9998)
    throw new Error('Financial year must be a four-digit year.');
  return {
    year,
    from: new Date(Date.UTC(year, 3, 1)),
    to: new Date(Date.UTC(year + 1, 3, 1)),
  };
}

export function summarizeAnnualCommission(rows: AnnualCommissionRow[]) {
  let creditsPaise = 0;
  let reversalsPaise = 0;
  for (const row of rows) {
    if (!Number.isSafeInteger(row.amountPaise) || row.amountPaise < 0)
      throw new Error('Commission amounts must be safe integer paise.');
    if (row.direction === 'debit' || row.direction === 'reversal')
      reversalsPaise += row.amountPaise;
    else creditsPaise += row.amountPaise;
    if (!Number.isSafeInteger(creditsPaise) || !Number.isSafeInteger(reversalsPaise))
      throw new Error('Commission totals exceed safe integer paise.');
  }
  const netPaise = creditsPaise - reversalsPaise;
  if (!Number.isSafeInteger(netPaise))
    throw new Error('Commission net exceeds safe integer paise.');
  return { creditsPaise, reversalsPaise, netPaise };
}
