import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveGstSnapshot } from '../src/modules/billing/gst';

test('order GST snapshot adds tax to excluded service price and splits intra-state', () => {
  const snapshot = resolveGstSnapshot(100_000, 1_800, '29ABCDE1234F1Z5', '29PQRST1234T1Z6');
  assert.deepEqual(snapshot, {
    taxablePaise: 100_000,
    gstRateBp: 1_800,
    taxPaise: 18_000,
    cgstPaise: 9_000,
    sgstPaise: 9_000,
    igstPaise: 0,
    totalPaise: 118_000,
    supplierStateCode: '29',
    recipientStateCode: '29',
    taxType: 'intra_state',
  });
});

test('order GST snapshot uses IGST inter-state and half-up paise rounding', () => {
  const snapshot = resolveGstSnapshot(101, 1_800, '29ABCDE1234F1Z5', '27PQRST1234T1Z6');
  assert.equal(snapshot.taxPaise, 18);
  assert.equal(snapshot.totalPaise, 119);
  assert.equal(snapshot.cgstPaise, 0);
  assert.equal(snapshot.sgstPaise, 0);
  assert.equal(snapshot.igstPaise, 18);
  assert.equal(snapshot.taxType, 'inter_state');
});

test('missing or invalid GST inputs block order submission', () => {
  assert.throws(() => resolveGstSnapshot(100_000, undefined, '29ABCDE1234F1Z5', '29PQRST1234T1Z6'));
  assert.throws(() => resolveGstSnapshot(100_000, 1_800, 'XXABCDE1234F1Z5', '29PQRST1234T1Z6'));
  assert.throws(() => resolveGstSnapshot(100_000, 1_800, '29ABCDE1234F1Z5', undefined));
});

test('unregistered recipient resolves an explicit address state name', () => {
  const snapshot = resolveGstSnapshot(100_000, 1_800, '29ABCDE1234F1Z5', undefined, 'Karnataka');
  assert.equal(snapshot.recipientStateCode, '29');
  assert.equal(snapshot.totalPaise, 118_000);
});
