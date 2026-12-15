import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const migration = createRequire(__filename)('../migrations/202612150036-crm-customers.js') as {
  up(db: unknown): Promise<void>;
  down(db: unknown): Promise<void>;
};

test('customer migration is idempotent and down preserves customer records', async () => {
  const created = new Set<string>();
  const indexes = new Map<string, string[]>();
  const coll = (name: string) => ({
    createIndex: async (_keys: unknown, options: { name: string }) => {
      const names = indexes.get(name) ?? [];
      if (!names.includes(options.name)) names.push(options.name);
      indexes.set(name, names);
      return options.name;
    },
    dropIndex: async (indexName: string) =>
      indexes.set(
        name,
        (indexes.get(name) ?? []).filter((entry) => entry !== indexName),
      ),
  });
  const db = {
    listCollections: ({ name }: { name: string }) => ({
      toArray: async () => (created.has(name) ? [{ name }] : []),
    }),
    createCollection: async (name: string) => {
      created.add(name);
      return coll(name);
    },
    collection: coll,
  } as never;
  await migration.up(db);
  await migration.up(db);
  assert.deepEqual([...created].sort(), [
    'crm_customer_businesses',
    'crm_customer_notes',
    'crm_customers',
  ]);
  assert.equal(indexes.get('crm_customer_businesses')?.length, 2);
  await migration.down(db);
  assert.deepEqual([...created].sort(), [
    'crm_customer_businesses',
    'crm_customer_notes',
    'crm_customers',
  ]);
  assert.equal(indexes.get('crm_customer_businesses')?.length, 0);
});
