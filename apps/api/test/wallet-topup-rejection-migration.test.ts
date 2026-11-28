import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

type Migration = {
  up(db: MigrationDatabase): Promise<void>;
  down(db: MigrationDatabase): Promise<void>;
};
type MigrationDatabase = {
  listCollections(filter: { name: string }): {
    toArray(): Promise<Array<{ options: { validator: Record<string, unknown> } }>>;
  };
  command(command: Record<string, unknown>): Promise<void>;
};

const require = createRequire(__filename);
const migration =
  require('../migrations/202611290016-wallet-topup-rejection-reason.js') as Migration;

test('top-up rejection migration extends the validator and down removes only its field', async () => {
  const existingValidator: {
    $jsonSchema: { required: string[]; properties: Record<string, unknown> };
  } = {
    $jsonSchema: {
      required: ['partnerId', 'status'],
      properties: {
        partnerId: { bsonType: 'objectId' },
        status: { enum: ['pending', 'approved', 'rejected'] },
      },
    },
  };
  let activeValidator = structuredClone(existingValidator);
  const commands: Array<Record<string, unknown>> = [];
  const database: MigrationDatabase = {
    listCollections: () => ({
      toArray: async () => [{ options: { validator: activeValidator } }],
    }),
    command: async (command) => {
      commands.push(command);
      activeValidator = command.validator as typeof activeValidator;
    },
  };

  await migration.up(database);
  assert.deepEqual(activeValidator.$jsonSchema.required, ['partnerId', 'status']);
  assert.deepEqual(activeValidator.$jsonSchema.properties.partnerId, { bsonType: 'objectId' });
  assert.deepEqual(activeValidator.$jsonSchema.properties.rejectionReason, {
    bsonType: 'string',
    minLength: 1,
    maxLength: 500,
    pattern: '^[^\\r\\n]+$',
  });

  await migration.down(database);
  assert.equal(activeValidator.$jsonSchema.properties.rejectionReason, undefined);
  assert.deepEqual(activeValidator.$jsonSchema.properties.partnerId, { bsonType: 'objectId' });
  assert.equal(commands.length, 2);
  assert.ok(commands.every((command) => command.collMod === 'topups'));
});
