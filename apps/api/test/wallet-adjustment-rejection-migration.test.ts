import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

type Migration = {
  up(db: { command(command: Record<string, unknown>): Promise<void> }): Promise<void>;
  down(db: { command(command: Record<string, unknown>): Promise<void> }): Promise<void>;
};
const require = createRequire(__filename);
const migration =
  require('../migrations/202611300019-wallet-adjustment-rejections.js') as Migration;

test('wallet adjustment rejection migration extends status and decision metadata without dropping data', async () => {
  const commands: Record<string, unknown>[] = [];
  const db = { command: async (command: Record<string, unknown>) => void commands.push(command) };
  await migration.up(db);
  assert.equal(commands[0]?.collMod, 'wallet_adjustments');
  const validator = commands[0]?.validator as {
    $jsonSchema: {
      required: string[];
      properties: Record<string, { enum?: string[]; bsonType?: string; multipleOf?: number }>;
    };
  };
  assert.deepEqual(validator.$jsonSchema.properties.status?.enum, [
    'pending',
    'approved',
    'rejected',
  ]);
  assert.equal(validator.$jsonSchema.properties.rejectedByUserId?.bsonType, 'objectId');
  assert.equal(validator.$jsonSchema.properties.rejectedAt?.bsonType, 'date');
  assert.ok(validator.$jsonSchema.required.includes('amountPaise'));
  assert.equal(validator.$jsonSchema.properties.amountPaise?.multipleOf, 1);
  assert.deepEqual(validator.$jsonSchema.properties.direction?.enum, ['credit', 'debit']);
  await migration.down(db);
  assert.equal(commands.length, 1);
});
