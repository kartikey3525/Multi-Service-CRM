import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

type IndexState = {
  keys: Record<string, number>;
  options: { name: string; unique?: boolean; sparse?: boolean };
};
type MigrationDb = {
  createCollection(name: string, options: Record<string, unknown>): Promise<void>;
  command(command: Record<string, unknown>): Promise<void>;
  collection(name: string): {
    createIndex(
      keys: Record<string, number>,
      options: { name: string; unique?: boolean; sparse?: boolean },
    ): Promise<void>;
    dropIndex(name: string): Promise<void>;
  };
};
type Migration = { up(db: MigrationDb): Promise<void>; down(db: MigrationDb): Promise<void> };
const require = createRequire(__filename);
const migration = require('../migrations/202611300022-plan-id-entitlements.js') as Migration;

function makeDb() {
  const collections: Array<{ name: string; options: Record<string, unknown> }> = [];
  const indexes: IndexState[] = [];
  const commands: Array<Record<string, unknown>> = [];
  const dropped: string[] = [];
  const db: MigrationDb = {
    createCollection: async (name, options) => {
      collections.push({ name, options });
    },
    command: async (command) => {
      commands.push(command);
    },
    collection: () => ({
      createIndex: async (keys, options) => {
        indexes.push({ keys, options });
      },
      dropIndex: async (name) => {
        dropped.push(name);
      },
    }),
  };
  return { db, collections, indexes, commands, dropped };
}

test('plan ID entitlement migration validates policy status and creates partner-safe indexes', async () => {
  const state = makeDb();
  await migration.up(state.db);
  assert.equal(state.collections[0]?.name, 'plan_id_entitlements');
  const validator = state.collections[0]?.options.validator as {
    $jsonSchema: { required: string[]; properties: Record<string, unknown> };
  };
  assert.ok(validator.$jsonSchema.required.includes('partnerId'));
  assert.ok(validator.$jsonSchema.required.includes('invoiceId'));
  assert.ok(validator.$jsonSchema.required.includes('quotaSnapshot'));
  assert.deepEqual(validator.$jsonSchema.properties.status, {
    enum: ['awaiting_payment', 'policy_required'],
  });
  assert.deepEqual(
    state.indexes.map(({ keys, options }) => ({
      keys,
      name: options.name,
      unique: options.unique,
    })),
    [
      {
        keys: { invoiceId: 1 },
        name: 'plan_id_entitlements_invoice_unique',
        unique: true,
      },
      {
        keys: { applicationId: 1 },
        name: 'plan_id_entitlements_application_unique',
        unique: true,
      },
      {
        keys: { partnerId: 1, status: 1, createdAt: -1 },
        name: 'plan_id_entitlements_partner_status_created',
        unique: undefined,
      },
    ],
  );
  assert.equal(state.indexes[1]?.options.sparse, true);
});

test('plan ID entitlement migration preserves records when rolled back', async () => {
  const state = makeDb();
  await migration.down(state.db);
  assert.equal(state.collections.length, 0);
  assert.deepEqual(state.dropped.sort(), [
    'plan_id_entitlements_application_unique',
    'plan_id_entitlements_invoice_unique',
    'plan_id_entitlements_partner_status_created',
  ]);
  assert.deepEqual(state.commands, [{ collMod: 'plan_id_entitlements', validator: {} }]);
});

test('plan ID entitlement migration updates a collection created by the running API', async () => {
  const state = makeDb();
  state.db.createCollection = async () => {
    throw { code: 48, codeName: 'NamespaceExists' };
  };
  await migration.up(state.db);
  assert.equal(state.commands[0]?.collMod, 'plan_id_entitlements');
  assert.equal(state.collections.length, 0);
  assert.equal(state.indexes.length, 3);
});
