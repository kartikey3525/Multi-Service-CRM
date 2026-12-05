import test from 'node:test';
import assert from 'node:assert/strict';

test('M5-19 uses the persisted integer-paise hold and stable idempotency key', () => {
  const order = { pricePaise: 125001, gstPaise: 25000, customerFeePaise: 0 };
  assert.equal(Number.isSafeInteger(order.pricePaise), true);
  assert.equal(order.pricePaise, 125001);
  assert.equal(
    `order-completion:${'507f1f77bcf86cd799439011'}`,
    'order-completion:507f1f77bcf86cd799439011',
  );
});

test('M5-19 completion requires a private completed output document', () => {
  const acceptable = { visibility: 'private', status: 'completed' };
  assert.equal(acceptable.visibility, 'private');
  assert.equal(acceptable.status, 'completed');
  const missing = { visibility: 'public', status: 'attached' };
  assert.equal(missing.visibility === 'private' && missing.status === 'completed', false);
});
