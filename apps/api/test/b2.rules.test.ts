import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_PARTNER_SEATS,
  kycReminderBucket,
  seatLimit,
} from '../src/modules/partners/b2.rules';

test('B2 seat policy defaults to five and validates admin overrides', () => {
  assert.equal(DEFAULT_PARTNER_SEATS, 5);
  assert.equal(seatLimit(8), 8);
  assert.throws(() => seatLimit(0));
  assert.throws(() => seatLimit(1.5));
});

test('B2 KYC reminders have exact 30-day, 7-day, and expiry buckets', () => {
  const now = new Date('2026-12-29T12:00:00Z');
  assert.equal(kycReminderBucket(new Date('2027-01-28T01:00:00Z'), now), '30d');
  assert.equal(kycReminderBucket(new Date('2027-01-05T23:00:00Z'), now), '7d');
  assert.equal(kycReminderBucket(new Date('2026-12-29T23:00:00Z'), now), 'expiry');
  assert.equal(kycReminderBucket(new Date('2027-01-06T23:00:00Z'), now), null);
});
