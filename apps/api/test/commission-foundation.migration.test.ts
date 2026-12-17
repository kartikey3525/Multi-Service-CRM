import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const migration = createRequire(__filename)(
  '../migrations/202612170040-commission-payout-foundation.js',
) as { up(db: unknown): Promise<void>; down(db: unknown): Promise<void> };

test('commission payout foundation migration is idempotent and preserves unrelated collections', async () => {
  const collections = new Set<string>();
  const indexes = new Map<string, string[]>();
  const db = {
    listCollections: ({ name }: { name: string }) => ({
      toArray: async () => (collections.has(name) ? [{ name }] : []),
    }),
    createCollection: async (name: string) => {
      collections.add(name);
    },
    collection: (name: string) => ({
      createIndex: async (_keys: unknown, options: { name: string }) => {
        const current = indexes.get(name) ?? [];
        if (!current.includes(options.name)) current.push(options.name);
        indexes.set(name, current);
      },
      drop: async () => {
        collections.delete(name);
      },
    }),
  } as never;
  await migration.up(db);
  await migration.up(db);
  assert.deepEqual([...collections].sort(), [
    'payout_batch_entries',
    'payout_batches',
    'payout_requests',
  ]);
  assert.equal(indexes.get('payout_batch_entries')?.length, 2);
  await migration.down(db);
  assert.equal(collections.size, 0);
});
