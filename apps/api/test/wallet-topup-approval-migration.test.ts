import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

type Cursor = {
  toArray(): Promise<Array<{ _id: string; reference: string; referenceKey?: string }>>;
};
type Collection = {
  find(filter: Record<string, unknown>, options?: Record<string, unknown>): Cursor;
  bulkWrite(batch: unknown[], options?: Record<string, unknown>): Promise<unknown>;
  createIndex(keys: unknown, options: unknown): Promise<unknown>;
};
type ImmutableDatabase = {
  createCollection(name: string, options: unknown): Promise<void>;
  command(command: Record<string, unknown>): Promise<void>;
  collection(name: string): Pick<Collection, 'createIndex'>;
};
type MigrationDatabase = {
  client: { db(name: string): ImmutableDatabase };
  listCollections(filter: Record<string, unknown>): {
    toArray(): Promise<Array<{ options: { validator: Record<string, unknown> } }>>;
  };
  command(command: Record<string, unknown>): Promise<unknown>;
  collection(name: string): Collection;
};
type Migration = { up(db: MigrationDatabase): Promise<void> };
const require = createRequire(__filename);
const migration = require('../migrations/202611290017-topup-approval-ledger.js') as Migration;

function databaseWith(records: Array<{ _id: string; reference: string; referenceKey?: string }>) {
  const writes: unknown[] = [];
  const indexes: Array<{ keys: unknown; options: unknown }> = [];
  const commands: Array<Record<string, unknown>> = [];
  const validators = [
    {
      options: {
        validator: {
          $jsonSchema: {
            required: ['partnerId'],
            properties: { partnerId: { bsonType: 'objectId' } },
          },
        },
      },
    },
  ];
  const immutable = {
    createCollection: async (name: string, options: unknown) => {
      if (!name || !options) throw new Error('invalid collection options');
    },
    command: async (command: Record<string, unknown>) => {
      commands.push(command);
    },
    collection: () => ({
      createIndex: async (keys: unknown, options: unknown) => {
        indexes.push({ keys, options });
      },
    }),
  };
  const db = {
    client: {
      db: (name: string) => {
        if (!name) throw new Error('database name is required');
        return immutable;
      },
    },
    listCollections: () => ({ toArray: async () => validators }),
    command: async (command: Record<string, unknown>) => {
      commands.push(command);
    },
    collection: () => ({
      find: () => ({ toArray: async () => records }),
      bulkWrite: async (batch: unknown[]) => {
        writes.push(...batch);
      },
      createIndex: async (keys: unknown, options: unknown) => {
        indexes.push({ keys, options });
      },
    }),
  };
  return { db, writes, indexes, commands };
}

test('top-up approval migration backfills normalized keys and creates unique reference and ledger indexes', async () => {
  const state = databaseWith([
    { _id: '1', reference: ' UTR-A 91 ' },
    { _id: '2', reference: 'Bank.77', referenceKey: 'old' },
  ]);
  await migration.up(state.db as MigrationDatabase);
  assert.equal(state.writes.length, 2);
  assert.deepEqual(state.writes[0], {
    updateOne: { filter: { _id: '1' }, update: { $set: { referenceKey: 'utra91' } } },
  });
  assert.ok(
    state.indexes.some(
      ({ options }) => (options as { name?: string }).name === 'topups_reference_unique',
    ),
  );
  assert.ok(
    state.indexes.some(
      ({ options }) => (options as { name?: string }).name === 'ledger_idempotency_unique',
    ),
  );
  const validator = state.commands.find((command) => command.collMod === 'topups')?.validator as {
    $jsonSchema: { required: string[] };
  };
  assert.ok(validator.$jsonSchema.required.includes('referenceKey'));
});

test('top-up approval migration rejects normalized collisions before writing', async () => {
  const state = databaseWith([
    { _id: '1', reference: 'UTR-91' },
    { _id: '2', reference: ' utr 91 ' },
  ]);
  await assert.rejects(migration.up(state.db as MigrationDatabase), /collide after normalization/);
  assert.equal(state.writes.length, 0);
  assert.equal(state.indexes.length, 0);
});
