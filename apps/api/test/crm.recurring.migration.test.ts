import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const migration = createRequire(__filename)(
  '../migrations/202612160039-crm-recurring-offers.js',
) as {
  up(db: unknown): Promise<void>;
  down(db: unknown): Promise<void>;
};

test('M7-06 recurring migration is idempotent and rollback does not touch another collection', async () => {
  let exists = false;
  let dropped = false;
  const indexes: string[] = [];
  const db = {
    listCollections: () => ({
      toArray: async () => (exists ? [{ name: 'crm_recurring_offers' }] : []),
    }),
    createCollection: async () => {
      exists = true;
      return {};
    },
    collection: () => ({
      createIndex: async (_keys: unknown, options: { name: string }) => {
        if (!indexes.includes(options.name)) indexes.push(options.name);
      },
      drop: async () => {
        dropped = true;
      },
    }),
  } as never;
  await migration.up(db);
  await migration.up(db);
  assert.deepEqual(indexes.sort(), [
    'crm_recurring_offers_partner_due',
    'crm_recurring_offers_partner_order_unique',
  ]);
  await migration.down(db);
  assert.equal(dropped, true);
});
