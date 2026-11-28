import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeTopupReference } from '../src/modules/wallet/topup-reference';

test('top-up reference normalization ignores case, whitespace, and punctuation separators', () => {
  assert.equal(normalizeTopupReference('  UTR-AX 91/2.  '), 'utrax912');
  assert.equal(normalizeTopupReference('utr ax91-2'), 'utrax912');
});

test('top-up reference normalization leaves an empty key for invalid references', () => {
  assert.equal(normalizeTopupReference(' - / . '), '');
});
