import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import mongoose, { Types } from 'mongoose';
import { Permission } from '@franchise-crm/shared';
import type { Actor } from '../src/common/actor';

const testUri = process.env.MONGODB_TEST_URI;

test(
  'M5-19 commission provider persists one integer-paise credit and replays it',
  {
    skip: testUri ? false : 'Set MONGODB_TEST_URI to a test-only MongoDB replica set.',
  },
  async () => {
    assert.ok(testUri);
    const parsed = new URL(testUri);
    const dbName = `crm_test_commission_${randomUUID().replaceAll('-', '')}`;
    parsed.pathname = `/${dbName}`;
    process.env.MONGODB_IMMUTABLE_DATABASE = `${dbName}_immutable`;
    const [
      { WalletModel },
      { LedgerEntryModel },
      { LedgerRepository },
      { WalletRepository },
      { CommissionEngineRepository },
      { CommissionEngineService },
      { CommissionEntryModel, CommissionRuleModel },
      { PartnersRepository },
    ] = await Promise.all([
      import('../src/modules/wallet/models'),
      import('../src/modules/wallet/ledger.models'),
      import('../src/modules/wallet/ledger.repository'),
      import('../src/modules/wallet/wallet.repository'),
      import('../src/modules/commissions/commission-engine.repository'),
      import('../src/modules/commissions/commission-engine.service'),
      import('../src/modules/commissions/commission.models'),
      import('../src/modules/partners/partners.repository'),
    ]);
    await mongoose.connect(parsed.toString());
    const partnerId = new Types.ObjectId();
    const walletId = new Types.ObjectId();
    const orderId = new Types.ObjectId();
    const serviceId = new Types.ObjectId();
    const actor: Actor = {
      userId: new Types.ObjectId().toHexString(),
      kind: 'admin',
      roleKeys: [],
      permissions: new Set([Permission.ordersProcess]),
    };
    try {
      await Promise.all([
        WalletModel.init(),
        LedgerEntryModel.init(),
        CommissionRuleModel.init(),
        CommissionEntryModel.init(),
      ]);
      await WalletModel.create({
        _id: walletId,
        partnerId,
        balancePaise: 10_000,
        heldPaise: 0,
        currency: 'INR',
        status: 'active',
      });
      await CommissionRuleModel.create({
        serviceId,
        partnerId,
        rateBps: 500,
        effectiveFrom: new Date('2026-01-01'),
        approvedAt: new Date('2026-01-01'),
        version: 1,
        active: true,
      });
      const service = new CommissionEngineService(
        new CommissionEngineRepository(),
        new WalletRepository(),
        new LedgerRepository(),
        new PartnersRepository(),
      );
      const order = {
        _id: orderId,
        partnerId,
        serviceId,
        createdAt: new Date('2026-02-01'),
      } as never;
      const session = await mongoose.startSession();
      try {
        const result = await session.withTransaction(() =>
          service.creditForCompletion(actor, order, 1_000, session, walletId),
        );
        assert.equal((result as { amountPaise: number }).amountPaise, 50);
      } finally {
        await session.endSession();
      }
      const replaySession = await mongoose.startSession();
      try {
        const replay = await replaySession.withTransaction(() =>
          service.creditForCompletion(actor, order, 1_000, replaySession, walletId),
        );
        assert.equal((replay as { replayed?: boolean }).replayed, undefined);
        assert.equal((replay as { amountPaise: number }).amountPaise, 50);
      } finally {
        await replaySession.endSession();
      }
      assert.equal(await CommissionEntryModel.countDocuments({ orderId, type: 'commission' }), 1);
      assert.equal(
        await LedgerEntryModel.countDocuments({
          idempotencyKey: `order-commission:${orderId.toHexString()}`,
        }),
        1,
      );
      const wallet = await WalletModel.findById(walletId).lean();
      assert.equal(wallet?.balancePaise, 10_050);
    } finally {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.useDb(`${dbName}_immutable`).dropDatabase();
      await mongoose.disconnect();
    }
  },
);
