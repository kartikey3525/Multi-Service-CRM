import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

type ApplicationInvoiceMigration = {
  up(db: { collection(name: string): unknown }): Promise<void>;
};

const require = createRequire(__filename);
const migration =
  require('../migrations/202611280012-application-plan-invoice.js') as ApplicationInvoiceMigration;

test('application invoice migration enforces one originating invoice per application', async () => {
  const calls: Array<{ name: string; keys?: unknown; options?: unknown }> = [];
  const invoices = {
    createIndex: async (keys: unknown, options: unknown) =>
      calls.push({ name: 'createIndex', keys, options }),
  };

  await migration.up({ collection: (name) => (name === 'invoices' ? invoices : undefined) });

  assert.deepEqual(calls, [
    {
      name: 'createIndex',
      keys: { applicationId: 1 },
      options: { unique: true, sparse: true, name: 'invoices_application_unique' },
    },
  ]);
});
