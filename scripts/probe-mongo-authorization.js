function collectLedgerPrivileges(authInfo) {
  const actions = new Set();
  for (const grant of authInfo?.authenticatedUserPrivileges ?? []) {
    if (
      grant.resource?.db === 'crm_immutable' &&
      ['', 'ledger_entries'].includes(grant.resource?.collection ?? '')
    ) {
      for (const action of grant.actions ?? []) actions.add(action);
    }
  }
  return [...actions].sort();
}

async function run() {
  const immutable = db.getSiblingDB('crm_immutable');
  const authInfo = db.runCommand({ connectionStatus: 1, showPrivileges: true }).authInfo;
  const ledgerPrivileges = collectLedgerPrivileges(authInfo);
  if (!ledgerPrivileges.includes('find') || !ledgerPrivileges.includes('insert')) {
    throw new Error(
      'FAIL: runtime role must have find and insert on crm_immutable.ledger_entries.',
    );
  }
  if (ledgerPrivileges.some((action) => !['find', 'insert'].includes(action))) {
    throw new Error(
      `FAIL: runtime ledger privileges must be find+insert only; found ${ledgerPrivileges.join(', ')}.`,
    );
  }
  const id = `authorization-probe-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const probe = { _id: id, action: 'authorization_probe', entity: 'probe', createdAt: new Date() };
  await immutable.audit_log.insertOne(probe);
  if ((await immutable.audit_log.findOne({ _id: id }))?.action !== 'authorization_probe') {
    throw new Error('FAIL: runtime role could not read appended audit entry.');
  }
  await immutable.ledger_entries.findOne({ _id: `authorization-probe-${id}` });
  for (const [collection, label, operation] of [
    [
      'audit_log',
      'update',
      () => immutable.audit_log.updateOne({ _id: id }, { $set: { action: 'tampered' } }),
    ],
    ['audit_log', 'delete', () => immutable.audit_log.deleteOne({ _id: id })],
    [
      'ledger_entries',
      'update',
      () =>
        immutable.ledger_entries.updateOne(
          { _id: `authorization-probe-${id}` },
          { $set: { description: 'tampered' } },
        ),
    ],
    [
      'ledger_entries',
      'delete',
      () => immutable.ledger_entries.deleteOne({ _id: `authorization-probe-${id}` }),
    ],
  ]) {
    try {
      await operation();
      throw new Error(`FAIL: runtime role unexpectedly permitted ${collection} ${label}.`);
    } catch (error) {
      if (error.message.startsWith('FAIL:')) throw error;
      if (![13, 8000].includes(error.code)) throw error;
    }
  }
  print(
    'PASS: runtime ledger privileges are find+insert only; immutable audit and ledger update/delete are denied.',
  );
}

if (typeof module !== 'undefined' && module.exports) module.exports = { collectLedgerPrivileges };
if (typeof db !== 'undefined')
  run().catch((error) => {
    print(error.stack ?? error.message ?? 'FAIL: authorization probe failed.');
    quit(1);
  });
