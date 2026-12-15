import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import { ReminderModel } from '../src/modules/crm/models';
import { normalizeDeliveryKey, parseFutureDueDate } from '../src/modules/crm/reminder.rules';

test('reminders validate synthetic customer due dates and stable delivery keys', () => {
  const reminder = new ReminderModel({
    partnerId: new mongoose.Types.ObjectId(),
    customerId: new mongoose.Types.ObjectId(),
    title: 'Return due',
    dueAt: new Date('2027-01-15T10:00:00.000Z'),
    status: 'open',
    deliveryKey: 'customer-return-1',
  });
  assert.equal(reminder.validateSync(), undefined);
  assert.equal(normalizeDeliveryKey('  CUSTOMER-RETURN-1 '), 'customer-return-1');
});

test('reminder due-date rules reject invalid and past dates', () => {
  assert.equal(parseFutureDueDate('not-a-date', new Date('2026-12-15T00:00:00.000Z')), null);
  assert.equal(
    parseFutureDueDate('2026-12-14T23:59:59.000Z', new Date('2026-12-15T00:00:00.000Z')),
    null,
  );
  assert.equal(
    parseFutureDueDate(
      '2026-12-16T00:00:00.000Z',
      new Date('2026-12-15T00:00:00.000Z'),
    )?.toISOString(),
    '2026-12-16T00:00:00.000Z',
  );
});
