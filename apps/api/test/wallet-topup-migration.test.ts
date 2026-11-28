import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

type TopupMigration = {
  up(db: {
    createCollection(name: string, options: unknown): Promise<void>;
    collection(name: string): {
      createIndex(keys: unknown, options: unknown): Promise<void>;
    };
  }): Promise<void>;
};

const require = createRequire(__filename);
const migration = require('../migrations/202611290015-wallet-topup-requests.js') as TopupMigration;

test('top-up migration validates private proof metadata and indexes partner request history', async () => {
  let collection: { name: string; options: unknown } | undefined;
  const indexes: Array<{ keys: unknown; options: unknown }> = [];
  await migration.up({
    createCollection: async (name, options) => {
      collection = { name, options };
    },
    collection: () => ({
      createIndex: async (keys, options) => {
        indexes.push({ keys, options });
      },
    }),
  });
  assert.equal(collection?.name, 'topups');
  const schema = (
    collection?.options as {
      validator: {
        $jsonSchema: { properties: Record<string, { multipleOf?: number; pattern?: string }> };
      };
    }
  ).validator.$jsonSchema;
  assert.equal(schema.properties.amountPaise?.multipleOf, 1);
  assert.equal(schema.properties.proofSizeBytes?.multipleOf, 1);
  assert.equal(schema.properties.proofFileKey?.pattern, '^wallet-topups/');
  assert.deepEqual(
    indexes.map(({ keys }) => keys),
    [
      { partnerId: 1, createdAt: -1 },
      { status: 1, createdAt: 1 },
    ],
  );
});
