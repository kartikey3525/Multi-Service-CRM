import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

type PaymentReferenceMigration = {
  up(db: { collection(name: string): unknown }): Promise<void>;
};

const require = createRequire(__filename);
const migration =
  require('../migrations/202611270011-normalized-payment-references.js') as PaymentReferenceMigration;

test('payment reference migration backfills normalized keys before creating the unique index', async () => {
  const rows = [
    { _id: 'payment-1', reference: '  Abc-123 ' },
    { _id: 'payment-2', reference: 'utr-456' },
  ];
  const calls: Array<{ name: string; value?: unknown }> = [];
  const payments = {
    find: () => ({ toArray: async () => rows }),
    bulkWrite: async (writes: unknown) => calls.push({ name: 'bulkWrite', value: writes }),
    dropIndex: async (name: string) => calls.push({ name: 'dropIndex', value: name }),
    createIndex: async (keys: unknown, options: unknown) =>
      calls.push({ name: 'createIndex', value: { keys, options } }),
  };
  await migration.up({ collection: (name) => (name === 'payments' ? payments : undefined) });
  assert.deepEqual(
    (calls[0]?.value as Array<{ updateOne: { update: { $set: { referenceKey: string } } } }>).map(
      (write) => write.updateOne.update.$set.referenceKey,
    ),
    ['ABC-123', 'UTR-456'],
  );
  assert.equal(calls.at(-1)?.name, 'createIndex');
  assert.deepEqual(
    (calls.at(-1)?.value as { options: { unique: boolean; name: string } }).options,
    { unique: true, name: 'payments_reference_key_unique' },
  );
});

test('payment reference migration rejects collisions before mutating the collection', async () => {
  const rows = [
    { _id: 'payment-1', reference: ' Abc-123 ' },
    { _id: 'payment-2', reference: 'abc-123' },
  ];
  const calls: string[] = [];
  const payments = {
    find: () => ({ toArray: async () => rows }),
    bulkWrite: async () => calls.push('bulkWrite'),
    dropIndex: async () => calls.push('dropIndex'),
    createIndex: async () => calls.push('createIndex'),
  };
  await assert.rejects(
    migration.up({ collection: (name) => (name === 'payments' ? payments : undefined) }),
    /collide after normalization/,
  );
  assert.deepEqual(calls, []);
});
