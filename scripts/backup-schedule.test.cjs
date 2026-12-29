const assert = require('node:assert/strict');
const test = require('node:test');
const { loadSchedule, retentionCutoff } = require('./backup-schedule.cjs');

test('backup schedule is daily with fourteen-day retention and external key', () => {
  const schedule = loadSchedule();
  assert.equal(schedule.frequency, 'daily');
  assert.equal(schedule.cron, '0 2 * * *');
  assert.equal(schedule.retentionDays, 14);
  assert.equal(schedule.encryptionKeyEnv, 'BACKUP_ENCRYPTION_KEY');
});

test('retention cutoff is exactly fourteen days before the run', () => {
  const now = new Date('2026-12-29T12:00:00Z');
  assert.equal(retentionCutoff(now).toISOString(), '2026-12-15T12:00:00.000Z');
});
