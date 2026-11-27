import assert from 'node:assert/strict';
import test from 'node:test';
import { invoiceTransitionAllowed } from '../src/modules/billing/invoice-lifecycle.service';

test('invoice lifecycle permits only draft issue/void and issued void transitions', () => {
  assert.equal(invoiceTransitionAllowed('draft', 'issued'), true);
  assert.equal(invoiceTransitionAllowed('draft', 'void'), true);
  assert.equal(invoiceTransitionAllowed('issued', 'void'), true);
  assert.equal(invoiceTransitionAllowed('issued', 'paid'), false);
  assert.equal(invoiceTransitionAllowed('paid', 'void'), false);
  assert.equal(invoiceTransitionAllowed('paid', 'issued'), false);
  assert.equal(invoiceTransitionAllowed('void', 'issued'), false);
  assert.equal(invoiceTransitionAllowed('void', 'paid'), false);
});
