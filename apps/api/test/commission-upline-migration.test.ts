import test from 'node:test';
import assert from 'node:assert/strict';

test('commission upline migration is a no-op when its collection is absent', async () => {
  const loaded = await import('../migrations/202612180041-commission-upline-unique.js');
  const migration = (loaded.default ?? loaded) as { up: (db: never) => Promise<void> };
  let touched = false;
  const db = {
    listCollections: () => ({ toArray: async () => [] }),
    collection: () => ({
      dropIndex: async () => {
        touched = true;
      },
      createIndex: async () => {
        touched = true;
      },
    }),
  } as never;
  await migration.up(db);
  assert.equal(touched, false);
});
