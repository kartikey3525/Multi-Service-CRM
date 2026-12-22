import test from 'node:test';
import assert from 'node:assert/strict';
import { parseReportRange, reportCsv } from '../src/modules/reports/report.rules';
test('report ranges are half-open and validated', () => {
  const result = parseReportRange({ from: '2026-01-01', to: '2026-02-01' });
  assert.equal(result.from?.toISOString(), '2026-01-01T00:00:00.000Z');
  assert.throws(() => parseReportRange({ from: 'bad' }));
  assert.throws(() => parseReportRange({ from: '2026-02-01', to: '2026-01-01' }));
});
test('report CSV is escaped and integer-safe', () => {
  const csv = reportCsv([{ status: 'in_process', count: 2, totalPaise: 1500 }]);
  assert.match(csv, /status,count,totalPaise/);
  assert.match(csv, /1500/);
  assert.doesNotMatch(csv, /customer|partnerId|email/i);
});
