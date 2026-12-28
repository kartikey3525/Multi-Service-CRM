import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

test('M10-07 dashboard index migration uses a named, reversible compound index', async () => {
  const source = readFileSync(
    resolve(process.cwd(), 'migrations/202612280050-orders-dashboard-index.js'),
    'utf8',
  );
  assert.match(source, /orders_partner_status_total/);
  assert.match(source, /partnerId: 1, status: 1, totalPaise: 1/);
  assert.match(source, /dropIndex\('orders_partner_status_total'\)/);
});
