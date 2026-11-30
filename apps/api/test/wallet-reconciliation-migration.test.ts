import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

type MigrationDb = {
  createCollection(name: string, options: Record<string, unknown>): Promise<void>;
  listCollections(filter: { name: string }): { next(): Promise<unknown> };
  command(command: Record<string, unknown>): Promise<void>;
  collection(name: string): {
    createIndex(keys: Record<string, number>, options: { name: string }): Promise<void>;
    dropIndex(name: string): Promise<void>;
  };
};
type Migration = { up(db: MigrationDb): Promise<void>; down(db: MigrationDb): Promise<void> };
const require = createRequire(__filename);
const migration =
  require('../migrations/202611300021-wallet-reconciliation-alerts.js') as Migration;

function makeDb() {
  const collections: Array<{ name: string; options: Record<string, unknown> }> = [];
  const indexes: Array<{ keys: Record<string, number>; name: string }> = [];
  const dropped: string[] = [];
  const commands: Array<Record<string, unknown>> = [];
  const db: MigrationDb = {
    createCollection: async (name, options) => {
      collections.push({ name, options });
    },
    listCollections: () => ({ next: async () => null }),
    command: async (command) => {
      commands.push(command);
    },
    collection: () => ({
      createIndex: async (keys, options) => {
        indexes.push({ keys, name: options.name });
      },
      dropIndex: async (name) => {
        dropped.push(name);
      },
    }),
  };
  return { db, collections, indexes, dropped, commands };
}

test('reconciliation migration creates alert validator and deduplicating indexes', async () => {
  const state = makeDb();
  await migration.up(state.db);
  assert.equal(state.collections[0]?.name, 'wallet_reconciliation_alerts');
  const validator = state.collections[0]?.options.validator as {
    $jsonSchema: { required: string[]; properties: Record<string, unknown> };
  };
  assert.ok(validator.$jsonSchema.required.includes('fingerprint'));
  assert.ok(validator.$jsonSchema.required.includes('walletId'));
  assert.ok(validator.$jsonSchema.required.includes('kind'));
  assert.deepEqual(validator.$jsonSchema.properties.kind, {
    enum: ['balance_mismatch', 'orphan_hold', 'duplicate_reference', 'missing_business_record'],
  });
  assert.deepEqual(state.indexes.map(({ name }) => name).sort(), [
    'wallet_reconciliation_fingerprint_unique',
    'wallet_reconciliation_partner_created',
  ]);
});

test('reconciliation migration adds its validator when Mongoose already created the collection', async () => {
  const state = makeDb();
  state.db.listCollections = () => ({
    next: async () => ({ name: 'wallet_reconciliation_alerts' }),
  });
  await migration.up(state.db);
  assert.equal(state.collections.length, 0);
  const command = state.commands[0];
  assert.equal(command?.collMod, 'wallet_reconciliation_alerts');
  assert.equal(command?.validationLevel, 'strict');
  assert.equal(state.indexes.length, 2);
});

test('reconciliation rollback keeps durable alerts and drops only its indexes', async () => {
  const state = makeDb();
  await migration.down(state.db);
  assert.deepEqual(state.dropped.sort(), [
    'wallet_reconciliation_fingerprint_unique',
    'wallet_reconciliation_partner_created',
  ]);
  assert.deepEqual(state.collections, []);
});
