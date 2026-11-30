import assert from 'node:assert/strict';
import test from 'node:test';
import { Types } from 'mongoose';
import type { Actor } from '../src/common/actor';
import { LedgerRepository } from '../src/modules/wallet/ledger.repository';

const repository = new LedgerRepository();

test('finance ledger reads reject partners and admins without wallet.read before database access', async () => {
  const partner: Actor = {
    userId: new Types.ObjectId().toString(),
    kind: 'partner',
    roleKeys: ['partner_owner'],
    permissions: new Set(['wallet.read']),
    partnerPath: [new Types.ObjectId().toString()],
  };
  const limitedAdmin: Actor = {
    userId: new Types.ObjectId().toString(),
    kind: 'admin',
    roleKeys: ['finance_reviewer'],
    permissions: new Set(['wallet.topup_approve']),
  };
  for (const actor of [partner, limitedAdmin]) {
    await assert.rejects(
      repository.listForFinance(actor, { page: 1, pageSize: 25 }),
      (error: unknown) => (error as { status?: number }).status === 403,
    );
  }
});
