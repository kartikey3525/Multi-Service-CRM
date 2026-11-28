import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

type WalletMigration = {
  up(db: {
    createCollection(name: string, options: unknown): Promise<void>;
    collection(name: string): { createIndex(keys: unknown, options: unknown): Promise<void> };
  }): Promise<void>;
};

const require = createRequire(__filename);
const migration = require('../migrations/202611290014-partner-wallets.js') as WalletMigration;

test('wallet migration validates paise fields and creates one wallet per partner', async () => {
  let created: { name: string; options: unknown } | undefined;
  let index: { keys: unknown; options: unknown } | undefined;
  await migration.up({
    createCollection: async (name, options) => {
      created = { name, options };
    },
    collection: () => ({
      createIndex: async (keys, options) => {
        index = { keys, options };
      },
    }),
  });
  assert.equal(created?.name, 'wallets');
  const schema = (
    created?.options as {
      validator: { $jsonSchema: { properties: Record<string, { multipleOf?: number }> } };
    }
  ).validator.$jsonSchema;
  assert.equal(schema.properties.balancePaise?.multipleOf, 1);
  assert.equal(schema.properties.heldPaise?.multipleOf, 1);
  assert.deepEqual(index?.keys, { partnerId: 1 });
  assert.equal((index?.options as { unique?: boolean }).unique, true);
});
