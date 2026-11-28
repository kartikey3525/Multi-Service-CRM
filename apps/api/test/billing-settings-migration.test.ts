import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

type BillingSettingsMigration = {
  up(db: { createCollection(name: string, options: unknown): Promise<void> }): Promise<void>;
};

const require = createRequire(__filename);
const migration =
  require('../migrations/202611290013-billing-payment-instructions.js') as BillingSettingsMigration;

test('billing settings migration creates a validated global payment instructions collection', async () => {
  let call: { name: string; options: unknown } | undefined;
  await migration.up({
    createCollection: async (name, options) => {
      call = { name, options };
    },
  });
  assert.equal(call?.name, 'billing_settings');
  const options = call?.options as { validator: { $jsonSchema: { required: string[] } } };
  assert.ok(options.validator.$jsonSchema.required.includes('accountNumber'));
  assert.ok(options.validator.$jsonSchema.required.includes('upiVpa'));
});
