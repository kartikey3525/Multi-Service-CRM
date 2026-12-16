import assert from 'node:assert/strict';
import test from 'node:test';
import { currentCalendarWeek, normalizeFunnelCounts } from '../src/modules/crm/dashboard.rules';

test('dashboard rules return Monday-to-Sunday boundaries and all funnel stages', () => {
  const week = currentCalendarWeek(new Date('2026-12-16T12:00:00.000Z'));
  assert.equal(week.start.getDay(), 1);
  assert.equal(week.end.getDay(), 1);
  assert.equal(week.end.getTime() - week.start.getTime(), 7 * 24 * 60 * 60 * 1000);
  assert.deepEqual(normalizeFunnelCounts([{ _id: 'new', count: 2 }]), {
    new: 2,
    contacted: 0,
    qualified: 0,
    won: 0,
    lost: 0,
  });
});

test('dashboard rules reject malformed aggregation counts', () => {
  assert.deepEqual(normalizeFunnelCounts([{ _id: 'unknown', count: -1 }]), {
    new: 0,
    contacted: 0,
    qualified: 0,
    won: 0,
    lost: 0,
  });
});
