import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const migration = createRequire(__filename)(
  '../migrations/202612150038-crm-lead-conversion.js',
) as { up(db: unknown): Promise<void>; down(db: unknown): Promise<void> };

test('lead conversion migration adds and removes only the optional customer link', async () => {
  const properties: Record<string, unknown> = { stage: { enum: ['new'] } };
  let commands = 0;
  const db = {
    listCollections: () => ({
      toArray: async () => [
        { name: 'crm_leads', options: { validator: { $jsonSchema: { properties } } } },
      ],
    }),
    command: async () => {
      commands += 1;
    },
  } as never;
  await migration.up(db);
  assert.deepEqual(properties.customerId, { bsonType: 'objectId' });
  await migration.down(db);
  assert.equal('customerId' in properties, false);
  assert.equal(commands, 2);
});
