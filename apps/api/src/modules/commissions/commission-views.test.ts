import test from 'node:test';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';
import { parseCommissionQuery, toSafeCommissionItem } from './commission-views';

test('commission query bounds pagination and validates date filters', () => {
  assert.deepEqual(parseCommissionQuery({ page: '2', pageSize: '100' }), {
    page: 2,
    pageSize: 100,
    from: undefined,
    to: undefined,
  });
  assert.deepEqual(parseCommissionQuery({ page: '0', pageSize: '999' }), {
    page: 1,
    pageSize: 100,
    from: undefined,
    to: undefined,
  });
  assert.throws(() => parseCommissionQuery({ from: 'not-a-date' }), /date/i);
});

test('commission response is metadata-only and hides internal identifiers', () => {
  const result = toSafeCommissionItem(
    {
      _id: new Types.ObjectId('507f1f77bcf86cd799439011'),
      orderId: new Types.ObjectId('507f1f77bcf86cd799439012'),
      amountPaise: 1250,
      createdAt: new Date('2026-12-18T00:00:00Z'),
    },
    1,
  );
  assert.deepEqual(result, {
    entryReference: 'commission-9439011',
    orderReference: 'order-9439012',
    level: 1,
    status: 'payable',
    amountPaise: 1250,
    createdAt: '2026-12-18T00:00:00.000Z',
  });
  assert.equal('partnerId' in result, false);
});
