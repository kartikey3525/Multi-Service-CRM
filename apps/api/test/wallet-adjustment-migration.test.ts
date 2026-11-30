import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

type IndexState = { keys: Record<string, number>; options: { name: string } };
type MigrationDb = {
  createCollection(name: string, options: Record<string, unknown>): Promise<void>;
  command(command: Record<string, unknown>): Promise<void>;
  collection(name: string): {
    createIndex(keys: Record<string, number>, options: { name: string }): Promise<void>;
    dropIndex(name: string): Promise<void>;
  };
};
type Migration = { up(db: MigrationDb): Promise<void>; down(db: MigrationDb): Promise<void> };
const require = createRequire(__filename);
const migration = require('../migrations/202611300018-wallet-adjustments.js') as Migration;

function makeDb() {
  const collections: Array<{ name: string; options: Record<string, unknown> }> = [];
  const indexes: IndexState[] = [];
  const dropped: string[] = [];
  const db: MigrationDb = {
    createCollection: async (name, options) => {
      collections.push({ name, options });
    },
    command: async () => undefined,
    collection: () => ({
      createIndex: async (keys, options) => {
        indexes.push({ keys, options });
      },
      dropIndex: async (name) => {
        dropped.push(name);
      },
    }),
  };
  return { db, collections, indexes, dropped };
}

test('wallet adjustment migration creates validated collection and scoped queue indexes', async () => {
  const state = makeDb();
  await migration.up(state.db);
  assert.equal(state.collections[0]?.name, 'wallet_adjustments');
  const validator = state.collections[0]?.options.validator as {
    $jsonSchema: { required: string[]; properties: Record<string, unknown> };
  };
  assert.ok(validator.$jsonSchema.required.includes('amountPaise'));
  assert.ok(validator.$jsonSchema.required.includes('requestedByUserId'));
  assert.deepEqual(validator.$jsonSchema.properties.direction, { enum: ['credit', 'debit'] });
  assert.deepEqual(state.indexes.map((index) => index.options.name).sort(), [
    'wallet_adjustments_partner_created',
    'wallet_adjustments_status_created',
  ]);
});

test('wallet adjustment migration rollback preserves records and removes only its indexes', async () => {
  const state = makeDb();
  await migration.down(state.db);
  assert.deepEqual(state.dropped.sort(), [
    'wallet_adjustments_partner_created',
    'wallet_adjustments_status_created',
  ]);
  assert.equal(state.collections.length, 0);
});
