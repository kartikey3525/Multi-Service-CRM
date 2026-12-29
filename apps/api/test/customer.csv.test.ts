import test from 'node:test';
import assert from 'node:assert/strict';
import { customerCsvExport, parseCustomerCsv } from '../src/modules/crm/customer.csv';

test('customer CSV parser accepts existing fields and reports row errors', () => {
  const result = parseCustomerCsv(
    'fullName,mobile,email,consent\nAlice,9876543210,alice@example.test,true\n,BAD,,yes\n',
  );
  assert.equal(result.rows.length, 1);
  assert.deepEqual(result.rows[0], {
    fullName: 'Alice',
    mobile: '9876543210',
    email: 'alice@example.test',
    consent: true,
  });
  assert.equal(result.errors[0]?.row, 3);
});

test('customer CSV blocks formula injection and caps rows', () => {
  const formula = parseCustomerCsv(
    'fullName,mobile,email,consent\n=HYPERLINK(1),9876543210,,true\n',
  );
  assert.match(formula.errors[0]?.message ?? '', /formula/i);
  const tooMany = parseCustomerCsv(
    `fullName,mobile,email,consent\n${Array.from({ length: 5001 }, (_, i) => `N${i},9${String(i).padStart(9, '0')},,true`).join('\n')}`,
  );
  assert.match(tooMany.errors[0]?.message ?? '', /5,000/);
});

test('customer CSV export escapes cells and never emits formulas', () => {
  const csv = customerCsvExport([
    { fullName: 'Alice, A', mobile: '9876543210', email: 'a@example.test', consent: true },
  ]);
  assert.match(csv, /^fullName,mobile,email,consent\n/);
  assert.match(csv, /"Alice, A"/);
  assert.doesNotMatch(csv, /undefined|null/);
});
