import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import mongoose, { Types } from 'mongoose';
import { Permission } from '@franchise-crm/shared';
import type { Actor } from '../src/common/actor';
import { computePayoutTax } from '../src/modules/commissions/payout-batch-rules';

const sourceUri = process.env.MONGODB_TEST_URI;

const admin: Actor = {
  userId: new Types.ObjectId().toString(),
  kind: 'admin',
  roleKeys: ['finance_admin'],
  permissions: new Set([Permission.payoutsManage]),
};

function requestStub() {
  return { ip: '198.51.100.20', header: () => undefined, actor: admin } as never;
}

test(
  'M8-07 disposable Mongo batch/payment concurrency, replay, rollback and rounding checks',
  { skip: sourceUri ? false : 'Set MONGODB_TEST_URI to a disposable Mongo replica set.' },
  async () => {
    if (!sourceUri) throw new Error('MONGODB_TEST_URI is required.');
    const uri = new URL(sourceUri);
    const dbName = `crm_test_m807_${randomUUID().replaceAll('-', '')}`;
    const immutableName = `${dbName}_immutable`;
    uri.pathname = `/${dbName}`;
    process.env.MONGODB_IMMUTABLE_DATABASE = immutableName;
    await mongoose.connect(uri.toString());
    const [
      { AuditService },
      { CommissionEntryModel },
      { PayoutAdminRepository },
      { PayoutAdminService },
      { PayoutBatchEntryModel, PayoutBatchModel, PayoutRequestModel, PayoutSettingsModel },
      { LedgerEntryModel },
      { WalletModel },
      { LedgerRepository },
      { WalletRepository },
    ] = await Promise.all([
      import('../src/modules/identity/audit.service'),
      import('../src/modules/commissions/commission.models'),
      import('../src/modules/commissions/payout-admin.repository'),
      import('../src/modules/commissions/payout-admin.service'),
      import('../src/modules/commissions/payout.models'),
      import('../src/modules/wallet/ledger.models'),
      import('../src/modules/wallet/models'),
      import('../src/modules/wallet/ledger.repository'),
      import('../src/modules/wallet/wallet.repository'),
    ]);
    const payoutRequestModel = PayoutRequestModel as mongoose.Model<
      import('../src/modules/commissions/payout.models').PayoutRequestRecord
    >;
    const payoutBatchModel = PayoutBatchModel as mongoose.Model<
      import('../src/modules/commissions/payout.models').PayoutBatchRecord
    >;
    const commissionEntryModel = CommissionEntryModel as mongoose.Model<
      import('../src/modules/commissions/commission.models').CommissionEntryRecord
    >;
    const partnerId = new Types.ObjectId();
    const service = new PayoutAdminService(
      new PayoutAdminRepository(),
      new WalletRepository(),
      new LedgerRepository(),
      new AuditService(),
    );
    try {
      await Promise.all([
        payoutRequestModel.init(),
        payoutBatchModel.init(),
        PayoutBatchEntryModel.init(),
        PayoutSettingsModel.init(),
        WalletModel.init(),
        commissionEntryModel.init(),
        LedgerEntryModel.init(),
      ]);
      await PayoutSettingsModel.create({
        minimumPayoutPaise: 1,
        approved: true,
        requestSequence: 0,
        tdsRateBps: 200,
        tdsThresholdPaise: 2_000_000,
      });
      const wallet = await WalletModel.create({
        partnerId,
        balancePaise: 4_000_000,
        heldPaise: 0,
        currency: 'INR',
        status: 'active',
      });
      const fyDate = new Date('2026-04-01T00:00:00+05:30');
      const addCredit = (amountPaise: number) =>
        commissionEntryModel.create({
          walletId: wallet._id,
          partnerId,
          orderId: new Types.ObjectId(),
          type: 'commission',
          direction: 'credit',
          amountPaise,
          sourcePaise: amountPaise,
          ruleVersion: 1,
          idempotencyKey: `commission:${randomUUID()}`,
          createdBy: new Types.ObjectId(admin.userId),
          createdAt: fyDate,
        });

      const payoutRequests = [];
      const createdBatches = [];
      for (const [index, amountPaise] of [1_000_000, 1_000_000, 1_000_000].entries()) {
        await addCredit(amountPaise);
        const request = await payoutRequestModel.create({
          partnerId,
          amountPaise,
          status: 'pending',
          idempotencyKey: `r${index}:${randomUUID()}`,
        });
        payoutRequests.push(request);
        createdBatches.push(
          await service.createBatch(admin, { requestIds: [String(request._id)] }),
        );
      }
      const [first, second, third] = createdBatches;
      assert.equal(first.tdsPaise, 0);
      assert.equal(second.tdsPaise, 0);
      assert.equal(third.tdsPaise, 60_000);
      const batches = await payoutBatchModel.find({}).lean();
      assert.equal(batches.length, 3);

      const paymentAttempts = await Promise.allSettled(
        [first, second, third].map((batch) =>
          service.pay(admin, batch.id, { bankReference: `bank-${batch.id}` }),
        ),
      );
      assert.equal(paymentAttempts.filter((result) => result.status === 'fulfilled').length, 3);
      const replay = await service.pay(admin, first.id, { bankReference: 'ignored-replay' });
      assert.equal(replay.status, 'paid');
      assert.equal(await LedgerEntryModel.countDocuments({ referenceType: 'payout' }), 3);

      const concurrentPartner = new Types.ObjectId();
      const concurrentWallet = await WalletModel.create({
        partnerId: concurrentPartner,
        balancePaise: 3_000_000,
        heldPaise: 0,
        currency: 'INR',
        status: 'active',
      });
      await commissionEntryModel.insertMany(
        [1_000_000, 1_000_000, 1_000_000].map((amountPaise) => ({
          walletId: concurrentWallet._id,
          partnerId: concurrentPartner,
          orderId: new Types.ObjectId(),
          type: 'commission',
          direction: 'credit',
          amountPaise,
          sourcePaise: amountPaise,
          ruleVersion: 1,
          idempotencyKey: `concurrent-credit:${randomUUID()}`,
          createdBy: new Types.ObjectId(admin.userId),
          createdAt: fyDate,
        })),
      );
      const concurrentRequests = await payoutRequestModel.insertMany(
        [1_000_000, 1_000_000].map((amountPaise) => ({
          partnerId: concurrentPartner,
          amountPaise,
          status: 'pending',
          idempotencyKey: `concurrent-request:${randomUUID()}`,
        })),
      );
      const concurrentResults = await Promise.allSettled(
        concurrentRequests.map((request) =>
          service.createBatch(admin, { requestIds: [String(request._id)] }),
        ),
      );
      const concurrentTds = concurrentResults
        .filter(
          (result): result is PromiseFulfilledResult<{ tdsPaise: number }> =>
            result.status === 'fulfilled',
        )
        .reduce((sum, result) => sum + result.value.tdsPaise, 0);
      assert.equal(concurrentTds, 60_000, 'concurrent batches must apply the annual TDS only once');

      await commissionEntryModel.create({
        walletId: wallet._id,
        partnerId,
        orderId: new Types.ObjectId(),
        type: 'commission',
        direction: 'reversal',
        amountPaise: 100_000,
        sourcePaise: 100_000,
        ruleVersion: 1,
        idempotencyKey: `reversal:${randomUUID()}`,
        createdBy: new Types.ObjectId(admin.userId),
        createdAt: new Date('2027-03-31T18:29:59.999Z'),
      });
      await commissionEntryModel.create({
        walletId: wallet._id,
        partnerId,
        orderId: new Types.ObjectId(),
        type: 'commission',
        direction: 'credit',
        amountPaise: 100_000,
        sourcePaise: 100_000,
        ruleVersion: 1,
        idempotencyKey: `next-fy:${randomUUID()}`,
        createdBy: new Types.ObjectId(admin.userId),
        createdAt: new Date('2027-04-01T18:30:00.000Z'),
      });

      const lowBalancePartner = new Types.ObjectId();
      await WalletModel.create({
        partnerId: lowBalancePartner,
        balancePaise: 100,
        heldPaise: 0,
        currency: 'INR',
        status: 'active',
      });
      const lowRequest = await payoutRequestModel.create({
        partnerId: lowBalancePartner,
        amountPaise: 101,
        status: 'pending',
        idempotencyKey: `low:${randomUUID()}`,
      });
      const lowBatch = await service.createBatch(admin, { requestIds: [String(lowRequest._id)] });
      await assert.rejects(() => service.pay(admin, lowBatch.id, { bankReference: 'low-balance' }));
      assert.equal((await payoutBatchModel.findById(lowBatch.id).lean())?.status, 'draft');
      assert.equal(
        (await WalletModel.findOne({ partnerId: lowBalancePartner }).lean())?.balancePaise,
        100,
      );
      assert.equal(
        await LedgerEntryModel.countDocuments({ referenceId: new Types.ObjectId(lowBatch.id) }),
        0,
      );

      const rollbackPartner = new Types.ObjectId();
      const rollbackRequest = await payoutRequestModel.create({
        partnerId: rollbackPartner,
        amountPaise: 101,
        status: 'pending',
        idempotencyKey: `rollback:${randomUUID()}`,
      });
      const rollbackBatch = await service.createBatch(admin, {
        requestIds: [String(rollbackRequest._id)],
      });
      await assert.rejects(() =>
        service.pay(admin, rollbackBatch.id, { bankReference: 'rollback' }),
      );
      assert.equal((await payoutBatchModel.findById(rollbackBatch.id).lean())?.status, 'draft');
      assert.equal(
        (await payoutRequestModel.findById(rollbackRequest._id).lean())?.status,
        'batched',
      );

      const indexes = await PayoutBatchEntryModel.collection.indexes();
      assert.ok(indexes.some((index) => index.name === 'payout_batch_entries_request_unique'));
      assert.deepEqual(computePayoutTax(1, 5_000, 0), { grossPaise: 1, tdsPaise: 1, netPaise: 0 });
    } finally {
      await mongoose.connection.db?.dropDatabase();
      await mongoose.connection.useDb(immutableName).dropDatabase();
      await mongoose.disconnect();
    }
  },
);
