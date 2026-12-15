import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const migration = createRequire(__filename)(
  '../migrations/202612150037-crm-customer-order-link.js',
) as { up(db: unknown): Promise<void>; down(db: unknown): Promise<void> };

test('customer order-link migration extends only the existing orders validator', async () => {
  const props: Record<string, unknown> = { status: { enum: ['draft'] } };
  const commands: unknown[] = [];
  const db = {
    listCollections: () => ({
      toArray: async () => [
        { name: 'orders', options: { validator: { $jsonSchema: { properties: props } } } },
      ],
    }),
    command: async (command: unknown) => {
      commands.push(command);
    },
  } as never;
  await migration.up(db);
  assert.deepEqual(props.customerId, { bsonType: 'objectId' });
  await migration.down(db);
  assert.equal('customerId' in props, false);
  assert.equal(commands.length, 2);
});
