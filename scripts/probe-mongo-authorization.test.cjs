const assert = require('node:assert/strict');
const test = require('node:test');
const { collectLedgerPrivileges } = require('./probe-mongo-authorization.js');

test('authorization probe aggregates ledger privileges across matching grants', () => {
  const actions = collectLedgerPrivileges({
    authenticatedUserPrivileges: [
      { resource: { db: 'crm_immutable', collection: '' }, actions: ['find'] },
      { resource: { db: 'crm_immutable', collection: 'ledger_entries' }, actions: ['insert'] },
      { resource: { db: 'crm_immutable', collection: 'audit_log' }, actions: ['update'] },
    ],
  });
  assert.deepEqual(actions, ['find', 'insert']);
});

test('authorization probe exposes an unsafe action from any ledger grant', () => {
  const actions = collectLedgerPrivileges({
    authenticatedUserPrivileges: [
      { resource: { db: 'crm_immutable', collection: 'ledger_entries' }, actions: ['find'] },
      { resource: { db: 'crm_immutable', collection: '' }, actions: ['update'] },
    ],
  });
  assert.deepEqual(actions, ['find', 'update']);
});
