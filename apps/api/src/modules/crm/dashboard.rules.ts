export const LEAD_STAGES = ['new', 'contacted', 'qualified', 'won', 'lost'] as const;
export type LeadFunnel = Record<(typeof LEAD_STAGES)[number], number>;

export function currentCalendarWeek(now = new Date()) {
  const start = new Date(now);
  const day = start.getDay();
  const mondayOffset = day === 0 ? -6 : 1 - day;
  start.setDate(start.getDate() + mondayOffset);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  return { start, end };
}

export function normalizeFunnelCounts(rows: Array<{ _id?: unknown; count?: unknown }>): LeadFunnel {
  const result: LeadFunnel = { new: 0, contacted: 0, qualified: 0, won: 0, lost: 0 };
  for (const row of rows) {
    if (typeof row._id !== 'string' || !LEAD_STAGES.includes(row._id as never)) continue;
    const count =
      typeof row.count === 'number' && Number.isSafeInteger(row.count) && row.count > 0
        ? row.count
        : 0;
    result[row._id as keyof LeadFunnel] = count;
  }
  return result;
}
