import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCompanySettings } from '../src/modules/settings/company-settings.rules';
test('company settings normalize and validate GSTIN', () => {
  assert.deepEqual(
    parseCompanySettings({ companyName: ' Demo ', address: 'Office', gstin: 'abc123456789012' }),
    { companyName: 'Demo', address: 'Office', gstin: 'ABC123456789012' },
  );
  assert.throws(() => parseCompanySettings({ companyName: 'x', address: 'y', gstin: 'bad' }));
});
