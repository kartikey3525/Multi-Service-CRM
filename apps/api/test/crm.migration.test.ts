import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(__filename);
const migration = require('../migrations/202612150035-crm-foundation.js') as {
  up(db: unknown): Promise<void>;
  down(db: unknown): Promise<void>;
};

test('M7-01 CRM migration is idempotent and preserves records on down', async () => {
  const created = new Set<string>();
  const indexes = new Map<string, string[]>();
  const coll = (name: string) => ({
    createIndex: async (_keys: unknown, options: { name: string }) => {
      const names = indexes.get(name) ?? [];
      if (!names.includes(options.name)) names.push(options.name);
      indexes.set(name, names);
      return options.name;
    },
    dropIndex: async (indexName: string) => {
      indexes.set(
        name,
        (indexes.get(name) ?? []).filter((entry) => entry !== indexName),
      );
    },
  });
  const db = {
    listCollections: ({ name }: { name: string }) => ({
      toArray: async () => (created.has(name) ? [{ name }] : []),
    }),
    createCollection: async (name: string) => {
      created.add(name);
      return coll(name);
    },
    command: async () => undefined,
    collection: coll,
  } as never;

  await migration.up(db);
  await migration.up(db);
  assert.deepEqual([...created].sort(), ['crm_activities', 'crm_leads', 'crm_reminders']);
  assert.equal(indexes.get('crm_reminders')?.length, 2);
  await migration.down(db);
  assert.deepEqual([...created].sort(), ['crm_activities', 'crm_leads', 'crm_reminders']);
  assert.equal(indexes.get('crm_reminders')?.length, 0);
});
