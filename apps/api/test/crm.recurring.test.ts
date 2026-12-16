import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import { RecurringOfferModel } from '../src/modules/crm/recurring.models';
import { normalizeCadence, parseFutureRecurringDate } from '../src/modules/crm/recurring.rules';

test('recurring offer accepts supported cadence and future date', () => {
  const offer = new RecurringOfferModel({
    partnerId: new mongoose.Types.ObjectId(),
    customerId: new mongoose.Types.ObjectId(),
    sourceOrderId: new mongoose.Types.ObjectId(),
    cadence: 'quarterly',
    nextDueAt: new Date('2027-03-15T00:00:00.000Z'),
    status: 'offered',
  });
  assert.equal(offer.validateSync(), undefined);
  assert.equal(normalizeCadence(' QUARTERLY '), 'quarterly');
  assert.equal(
    parseFutureRecurringDate('2027-03-15T00:00:00.000Z', new Date('2027-01-01'))?.toISOString(),
    '2027-03-15T00:00:00.000Z',
  );
});

test('recurring offer rules reject unsupported cadence and non-future dates', () => {
  assert.equal(normalizeCadence('weekly'), null);
  assert.equal(parseFutureRecurringDate('not-a-date', new Date('2027-01-01')), null);
  assert.equal(parseFutureRecurringDate('2026-12-31T23:59:59.000Z', new Date('2027-01-01')), null);
});
