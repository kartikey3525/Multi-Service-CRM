export function parseReportRange(input: Record<string, unknown>) {
  const from = input.from ? new Date(String(input.from)) : undefined;
  const to = input.to ? new Date(String(input.to)) : undefined;
  if (from && Number.isNaN(from.getTime())) throw new Error('Invalid from date.');
  if (to && Number.isNaN(to.getTime())) throw new Error('Invalid to date.');
  if (from && to && from >= to) throw new Error('from must precede to.');
  return { from, to };
}
export function reportCsv(rows: Array<{ status: string; count: number; totalPaise: number }>) {
  const cell = (value: unknown) => `"${String(value).replaceAll('"', '""')}"`;
  return (
    [
      'status,count,totalPaise',
      ...rows.map((row) => [row.status, row.count, row.totalPaise].map(cell).join(',')),
    ].join('\n') + '\n'
  );
}
