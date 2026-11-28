import assert from 'node:assert/strict';
import test from 'node:test';
import { Types } from 'mongoose';
import type { Actor } from '../src/common/actor';
import { WalletRepository } from '../src/modules/wallet/wallet.repository';

const repo = new WalletRepository();

test('wallet reads reject actors without wallet.read before database access', async () => {
  const actor: Actor = {
    userId: new Types.ObjectId().toString(),
    kind: 'partner',
    roleKeys: ['partner_staff'],
    permissions: new Set(),
    partnerPath: [new Types.ObjectId().toString()],
  };
  await assert.rejects(
    repo.findForActor(actor, new Types.ObjectId().toString()),
    (error: unknown) => (error as { status?: number }).status === 403,
  );
});

test('wallet provisioning requires the finance payment-recording admin permission', async () => {
  const session = {} as never;
  const partnerId = new Types.ObjectId();
  const partnerActor: Actor = {
    userId: new Types.ObjectId().toString(),
    kind: 'partner',
    roleKeys: ['partner_owner'],
    permissions: new Set(['wallet.read']),
    partnerPath: [partnerId.toString()],
    partnerId: partnerId.toString(),
  };
  const limitedAdmin: Actor = {
    userId: new Types.ObjectId().toString(),
    kind: 'admin',
    roleKeys: ['support'],
    permissions: new Set(['wallet.read']),
  };
  for (const actor of [partnerActor, limitedAdmin]) {
    await assert.rejects(
      repo.ensureForActivatedPartner(actor, partnerId, session),
      (error: unknown) => (error as { status?: number }).status === 403,
    );
  }
});
