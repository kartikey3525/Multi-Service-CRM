import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

test('payout migrations use the migrate-mongo Db command API', () => {
  for (const name of [
    '202612180042-payout-request-idempotency.js',
    '202612180043-payout-batches.js',
    '202612180044-payout-settings.js',
  ]) {
    const source = readFileSync(resolve(process.cwd(), 'apps/api/migrations', name), 'utf8');
    assert.doesNotMatch(source, /runCommand/);
    assert.match(source, /\.command\(/);
  }
});
