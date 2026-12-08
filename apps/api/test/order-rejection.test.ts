import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeRejectionReason } from '../src/modules/orders/orders.service';

test('M5-20 rejection reasons strip controls before trimming', () => {
  assert.equal(normalizeRejectionReason('\u0000  Needs follow-up\n'), 'Needs follow-up');
  assert.equal(normalizeRejectionReason('   '), '');
  assert.equal(normalizeRejectionReason(42), '');
});

test('M5-20 rejection reasons preserve bounded visible text', () => {
  assert.equal(normalizeRejectionReason('  Hold released  '), 'Hold released');
  assert.equal(normalizeRejectionReason('x'.repeat(500)).length, 500);
});
