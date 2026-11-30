import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(__filename);
const migration = require('../migrations/202611300020-wallet-adjustment-decision-invariant.js') as {
  up(db: {
    listCollections(filter: Record<string, unknown>): { next(): Promise<unknown> };
    command(command: Record<string, unknown>): Promise<void>;
  }): Promise<void>;
  down(): Promise<void>;
};

test('wallet adjustment decision migration preserves the current validator and requires rejection metadata', async () => {
  const existingValidator = { $jsonSchema: { bsonType: 'object', required: ['amountPaise'] } };
  const commands: Record<string, unknown>[] = [];
  const db = {
    listCollections: () => ({
      next: async () => ({ name: 'wallet_adjustments', options: { validator: existingValidator } }),
    }),
    command: async (command: Record<string, unknown>) => void commands.push(command),
  };
  await migration.up(db);

  const command = commands[0] as {
    validator: { $and: Array<Record<string, unknown>> };
    validationLevel: string;
    validationAction: string;
  };
  assert.deepEqual(command.validator.$and[0], existingValidator);
  assert.deepEqual(command.validator.$and[1], {
    $or: [
      { status: { $nin: ['approved', 'rejected'] } },
      {
        status: 'approved',
        approvedByUserId: { $type: 'objectId' },
        approvedAt: { $type: 'date' },
      },
      {
        status: 'rejected',
        rejectedByUserId: { $type: 'objectId' },
        rejectedAt: { $type: 'date' },
        decisionNote: { $type: 'string', $ne: '' },
      },
    ],
  });
  assert.equal(command.validationLevel, 'strict');
  assert.equal(command.validationAction, 'error');
  assert.equal(await migration.down(), undefined);
});

test('wallet adjustment decision migration fails closed if the collection validator is missing', async () => {
  const db = {
    listCollections: () => ({ next: async () => ({ name: 'wallet_adjustments', options: {} }) }),
    command: async () => assert.fail('collMod must not run without the existing validator'),
  };
  await assert.rejects(migration.up(db), /must exist with a validator/);
});
