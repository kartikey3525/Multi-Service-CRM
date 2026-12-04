import 'reflect-metadata';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { Module } from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { NestFactory } from '@nestjs/core';
import mongoose from 'mongoose';
import type { NextFunction, Request as ExpressRequest, Response as ExpressResponse } from 'express';
import request from 'supertest';

const require = createRequire(__filename);
const testUri = process.env.MONGODB_TEST_URI;

test(
  'wallet reconciliation detects synthetic anomalies, persists idempotent alerts and never mutates money records',
  { skip: testUri ? false : 'Set MONGODB_TEST_URI to a test-only MongoDB replica set.' },
  async () => {
    if (!testUri) throw new Error('MONGODB_TEST_URI is required.');
    const parsedUri = new URL(testUri);
    assert.match(parsedUri.pathname, /(?:^|_)test(?:_|$)/i);
    const databaseName = `crm_test_recon_${randomUUID().replaceAll('-', '').slice(0, 18)}`;
    process.env.MONGODB_IMMUTABLE_DATABASE = `${databaseName}_immutable`;
    parsedUri.pathname = `/${databaseName}`;

    const [
      { AdminWalletReconciliationController },
      { WalletReconciliationService },
      { WalletReconciliationRepository },
      { WalletReconciliationAlertModel },
      { PermissionGuard },
      { SessionService },
      { PartnersRepository },
      { AuditService },
      { AuditModel, RoleModel, UserModel },
      { WalletModel, TopupModel },
      { WalletAdjustmentModel },
      { LedgerEntryModel },
    ] = await Promise.all([
      import('../src/modules/wallet/admin-wallet-reconciliation.controller'),
      import('../src/modules/wallet/wallet-reconciliation.service'),
      import('../src/modules/wallet/wallet-reconciliation.repository'),
      import('../src/modules/wallet/wallet-reconciliation.models'),
      import('../src/modules/identity/permission.guard'),
      import('../src/modules/identity/session.service'),
      import('../src/modules/partners/partners.repository'),
      import('../src/modules/identity/audit.service'),
      import('../src/modules/identity/models'),
      import('../src/modules/wallet/models'),
      import('../src/modules/wallet/wallet-adjustment.models'),
      import('../src/modules/wallet/ledger.models'),
    ]);
    const migration = require('../migrations/202611300021-wallet-reconciliation-alerts.js') as {
      up(db: NonNullable<typeof mongoose.connection.db>): Promise<void>;
    };
    const sessions = new Map<string, { userId: string; kind: 'partner' | 'admin' }>();
    let app: Awaited<ReturnType<typeof NestFactory.create>> | undefined;
    try {
      await mongoose.connect(parsedUri.toString());
      await Promise.all([
        AuditModel.init(),
        RoleModel.init(),
        UserModel.init(),
        WalletModel.init(),
        TopupModel.init(),
        WalletAdjustmentModel.init(),
        LedgerEntryModel.init(),
      ]);
      if (!mongoose.connection.db)
        throw new Error('Mongo test connection is missing its database.');
      await migration.up(mongoose.connection.db);
      await WalletReconciliationAlertModel.init();

      const financeRole = await RoleModel.create({
        key: `reconciliation-${randomUUID()}`,
        name: 'Reconciliation finance',
        kind: 'admin',
        permissions: ['wallet.read'],
        system: false,
      });
      const limitedRole = await RoleModel.create({
        key: `reconciliation-limited-${randomUUID()}`,
        name: 'Reconciliation limited',
        kind: 'admin',
        permissions: ['wallet.topup_approve'],
        system: false,
      });
      const finance = await UserModel.create({
        email: `reconciliation-${randomUUID()}@example.test`,
        name: 'Reconciliation finance',
        passwordHash: 'not-used-by-test-session',
        kind: 'admin',
        status: 'active',
        roleIds: [financeRole._id],
        totpEnabled: true,
        failedLogins: 0,
      });
      const limited = await UserModel.create({
        email: `reconciliation-limited-${randomUUID()}@example.test`,
        name: 'Reconciliation limited',
        passwordHash: 'not-used-by-test-session',
        kind: 'admin',
        status: 'active',
        roleIds: [limitedRole._id],
        totpEnabled: true,
        failedLogins: 0,
      });
      const partnerRole = await RoleModel.create({
        key: `reconciliation-partner-${randomUUID()}`,
        name: 'Reconciliation partner',
        kind: 'partner',
        permissions: ['wallet.read'],
        system: false,
      });
      const partner = await UserModel.create({
        email: `reconciliation-partner-${randomUUID()}@example.test`,
        name: 'Reconciliation partner',
        passwordHash: 'not-used-by-test-session',
        kind: 'partner',
        status: 'active',
        roleIds: [partnerRole._id],
        totpEnabled: true,
        failedLogins: 0,
      });
      sessions.set('finance', { userId: String(finance._id), kind: 'admin' });
      sessions.set('limited', { userId: String(limited._id), kind: 'admin' });
      sessions.set('partner', { userId: String(partner._id), kind: 'partner' });

      const partnerId = new mongoose.Types.ObjectId();
      const walletId = new mongoose.Types.ObjectId();
      const missingTopupId = new mongoose.Types.ObjectId();
      const missingAdjustmentId = new mongoose.Types.ObjectId();
      const pendingTopupId = new mongoose.Types.ObjectId();
      const mismatchedTopupId = new mongoose.Types.ObjectId();
      const rejectedAdjustmentId = new mongoose.Types.ObjectId();
      const mismatchedAdjustmentId = new mongoose.Types.ObjectId();
      const orderId = new mongoose.Types.ObjectId();
      await WalletModel.create({
        _id: walletId,
        partnerId,
        balancePaise: 1_500,
        heldPaise: 300,
        currency: 'INR',
        status: 'active',
      });
      const otherWalletId = new mongoose.Types.ObjectId();
      const testProof = {
        amountPaise: 100,
        paymentDate: new Date('2026-11-29T00:00:00.000Z'),
        reference: 'Synthetic reconciliation reference',
        proofFileKey: 'private-test/reconciliation-proof.pdf',
        proofContentType: 'application/pdf' as const,
        proofSizeBytes: 128,
      };
      await TopupModel.create([
        {
          _id: pendingTopupId,
          partnerId,
          walletId,
          ...testProof,
          referenceKey: `pending-${randomUUID()}`,
          requestedByUserId: finance._id,
          status: 'pending',
        },
        {
          _id: mismatchedTopupId,
          partnerId,
          walletId: otherWalletId,
          ...testProof,
          referenceKey: `approved-mismatched-${randomUUID()}`,
          requestedByUserId: finance._id,
          approvedByUserId: finance._id,
          approvedAt: new Date(),
          status: 'approved',
        },
        {
          partnerId,
          walletId,
          ...testProof,
          referenceKey: `approved-matching-${randomUUID()}`,
          requestedByUserId: finance._id,
          approvedByUserId: finance._id,
          approvedAt: new Date(),
          status: 'approved',
        },
      ]);
      await WalletAdjustmentModel.create([
        {
          _id: rejectedAdjustmentId,
          partnerId,
          walletId,
          direction: 'debit',
          reasonCode: 'manual_debit',
          amountPaise: 100,
          note: 'Synthetic rejected reconciliation fixture',
          status: 'rejected',
          requestedByUserId: finance._id,
          rejectedByUserId: limited._id,
          rejectedAt: new Date(),
          decisionNote: 'Synthetic test rejection',
        },
        {
          _id: mismatchedAdjustmentId,
          partnerId,
          walletId: otherWalletId,
          direction: 'debit',
          reasonCode: 'manual_debit',
          amountPaise: 100,
          note: 'Synthetic mismatched reconciliation fixture',
          status: 'approved',
          requestedByUserId: finance._id,
          approvedByUserId: limited._id,
          approvedAt: new Date(),
        },
        {
          partnerId,
          walletId,
          direction: 'debit',
          reasonCode: 'manual_debit',
          amountPaise: 100,
          note: 'Synthetic matching reconciliation fixture',
          status: 'approved',
          requestedByUserId: finance._id,
          approvedByUserId: limited._id,
          approvedAt: new Date(),
        },
      ]);
      const entryBase = {
        partnerId,
        walletId,
        balanceAfterPaise: 0,
        createdBy: finance._id,
        createdAt: new Date(),
      };
      await LedgerEntryModel.create([
        {
          ...entryBase,
          type: 'credit',
          amountPaise: 1_000,
          referenceType: 'topup',
          referenceId: missingTopupId,
          idempotencyKey: `recon-credit-1-${randomUUID()}`,
          description: 'Synthetic duplicate reference one',
        },
        {
          ...entryBase,
          type: 'credit',
          amountPaise: 500,
          referenceType: 'topup',
          referenceId: missingTopupId,
          idempotencyKey: `recon-credit-2-${randomUUID()}`,
          description: 'Synthetic duplicate reference two',
        },
        {
          ...entryBase,
          type: 'credit',
          amountPaise: 10,
          referenceType: 'topup',
          referenceId: pendingTopupId,
          idempotencyKey: `recon-pending-topup-${randomUUID()}`,
          description: 'Synthetic pending top-up reference',
        },
        {
          ...entryBase,
          type: 'credit',
          amountPaise: 10,
          referenceType: 'topup',
          referenceId: mismatchedTopupId,
          idempotencyKey: `recon-mismatched-topup-${randomUUID()}`,
          description: 'Synthetic mismatched top-up reference',
        },
        {
          ...entryBase,
          type: 'debit',
          amountPaise: 200,
          referenceType: 'adjustment',
          referenceId: missingAdjustmentId,
          idempotencyKey: `recon-adjustment-${randomUUID()}`,
          description: 'Synthetic missing adjustment',
        },
        {
          ...entryBase,
          type: 'debit',
          amountPaise: 10,
          referenceType: 'adjustment',
          referenceId: rejectedAdjustmentId,
          idempotencyKey: `recon-rejected-adjustment-${randomUUID()}`,
          description: 'Synthetic rejected adjustment reference',
        },
        {
          ...entryBase,
          type: 'debit',
          amountPaise: 10,
          referenceType: 'adjustment',
          referenceId: mismatchedAdjustmentId,
          idempotencyKey: `recon-mismatched-adjustment-${randomUUID()}`,
          description: 'Synthetic mismatched adjustment reference',
        },
        {
          ...entryBase,
          type: 'debit',
          amountPaise: 100,
          referenceType: 'order',
          referenceId: orderId,
          idempotencyKey: `recon-order-${randomUUID()}`,
          description: 'Synthetic unverifiable order',
        },
      ]);
      class WalletReconciliationTestModule {}
      Module({
        controllers: [AdminWalletReconciliationController],
        providers: [
          WalletReconciliationService,
          WalletReconciliationRepository,
          AuditService,
          PermissionGuard,
          Reflector,
          PartnersRepository,
          { provide: APP_GUARD, useExisting: PermissionGuard },
          {
            provide: SessionService,
            useValue: {
              getRequestSession: async (req: ExpressRequest) => {
                const value = sessions.get(req.header('x-test-session') ?? '');
                return value ? { value: { ...value, stage: 'authenticated' } } : null;
              },
              assertCsrf: async () => undefined,
            },
          },
        ],
      })(WalletReconciliationTestModule);
      app = await NestFactory.create(WalletReconciliationTestModule, { logger: false });
      app.use((req: ExpressRequest, _res: ExpressResponse, next: NextFunction) => {
        (req as ExpressRequest & { ip: string }).ip = '198.51.100.24';
        next();
      });
      app.setGlobalPrefix('api');
      await app.init();

      const http = app.getHttpServer();
      const base = '/api/v1/admin/wallet/reconciliation';
      await request(http).post(`${base}/run`).send({}).expect(401);
      await request(http).post(`${base}/run`).set('x-test-session', 'partner').send({}).expect(403);
      await request(http).get(`${base}/alerts`).set('x-test-session', 'limited').expect(403);
      await request(http)
        .post(`${base}/run`)
        .set('x-test-session', 'finance')
        .send({ afterWalletId: 'invalid' })
        .expect(400);
      const walletBefore = await WalletModel.findById(walletId).lean();
      const ledgerBefore = await LedgerEntryModel.find({ walletId }).sort({ _id: 1 }).lean();

      const first = await request(http)
        .post(`${base}/run`)
        .set('x-test-session', 'finance')
        .send({})
        .expect(201);
      assert.equal(first.body.scannedWallets, 1);
      assert.equal(first.body.alertCount, 9);
      assert.equal(first.body.byKind.balance_mismatch, 1);
      assert.equal(first.body.byKind.orphan_hold, 1);
      assert.equal(first.body.byKind.duplicate_reference, 1);
      assert.equal(first.body.byKind.missing_business_record, 6);
      assert.equal(first.body.unverifiableOrderReferences.length, 1);
      assert.deepEqual(first.body.walletResults, [
        {
          walletId: String(walletId),
          partnerId: String(partnerId),
          storedBalancePaise: 1_500,
          derivedBalancePaise: 1_200,
          heldPaise: 300,
          complete: true,
          matches: false,
        },
      ]);
      const afterFirstCount = await WalletReconciliationAlertModel.countDocuments({ walletId });
      const second = await request(http)
        .post(`${base}/run`)
        .set('x-test-session', 'finance')
        .send({})
        .expect(201);
      assert.equal(second.body.alertCount, first.body.alertCount);
      assert.equal(
        await WalletReconciliationAlertModel.countDocuments({ walletId }),
        afterFirstCount,
      );
      assert.notEqual(second.body.runId, first.body.runId);

      const listed = await request(http)
        .get(`${base}/alerts?pageSize=100`)
        .set('x-test-session', 'finance')
        .expect(200);
      assert.equal(listed.body.total, 9);
      assert.ok(
        listed.body.items.some((item: { kind: string }) => item.kind === 'balance_mismatch'),
      );
      const missingRecordProblems = new Map(
        listed.body.items
          .filter((item: { kind: string }) => item.kind === 'missing_business_record')
          .map(
            (item: {
              details: { referenceType: string; referenceId: string; problem: string };
            }) => [
              `${item.details.referenceType}:${item.details.referenceId}`,
              item.details.problem,
            ],
          ),
      );
      assert.equal(missingRecordProblems.get(`topup:${missingTopupId}`), 'record_missing');
      assert.equal(missingRecordProblems.get(`topup:${pendingTopupId}`), 'status_not_approved');
      assert.equal(missingRecordProblems.get(`topup:${mismatchedTopupId}`), 'wallet_mismatch');
      assert.equal(
        missingRecordProblems.get(`adjustment:${missingAdjustmentId}`),
        'record_missing',
      );
      assert.equal(
        missingRecordProblems.get(`adjustment:${rejectedAdjustmentId}`),
        'status_not_approved',
      );
      assert.equal(
        missingRecordProblems.get(`adjustment:${mismatchedAdjustmentId}`),
        'wallet_mismatch',
      );
      const walletAfter = await WalletModel.findById(walletId).lean();
      const ledgerAfter = await LedgerEntryModel.find({ walletId }).sort({ _id: 1 }).lean();
      assert.deepEqual(walletAfter, walletBefore);
      assert.deepEqual(ledgerAfter, ledgerBefore);
      const audit = await AuditModel.find({ action: 'wallet.reconciliation_completed' }).lean();
      assert.equal(audit.length, 2);
      assert.equal(audit[0]?.after?.alertCount, 9);

      const holds = mongoose.connection.db!.collection('order_holds');
      const hold = await holds.insertOne({
        walletId,
        partnerId,
        amountPaise: 300,
        status: 'active',
      });
      const reconciled = await request(http)
        .post(`${base}/run`)
        .set('x-test-session', 'finance')
        .send({})
        .expect(201);
      assert.equal(reconciled.body.byKind.orphan_hold, 0);
      await WalletModel.updateOne({ _id: walletId }, { $set: { heldPaise: 0 } });
      const mismatch = await request(http)
        .post(`${base}/run`)
        .set('x-test-session', 'finance')
        .send({})
        .expect(201);
      assert.equal(mismatch.body.byKind.orphan_hold, 1);
      await holds.deleteOne({ _id: hold.insertedId });
      await WalletModel.updateOne({ _id: walletId }, { $set: { heldPaise: 300 } });

      await WalletModel.insertMany(
        Array.from({ length: 501 }, () => ({
          partnerId: new mongoose.Types.ObjectId(),
          balancePaise: 0,
          heldPaise: 0,
          currency: 'INR' as const,
          status: 'active' as const,
        })),
      );
      const bounded = await request(http)
        .post(`${base}/run`)
        .set('x-test-session', 'finance')
        .send({})
        .expect(201);
      assert.equal(bounded.body.scannedWallets, 500);
      assert.equal(bounded.body.walletResults.length, 500);
      assert.ok(typeof bounded.body.continuation === 'string');
      const nextBatch = await request(http)
        .post(`${base}/run`)
        .set('x-test-session', 'finance')
        .send({ afterWalletId: bounded.body.continuation })
        .expect(201);
      assert.equal(nextBatch.body.scannedWallets, 2);
      assert.equal(nextBatch.body.continuation, null);

      const previousLastWallet = await WalletModel.findOne().sort({ _id: -1 }).select('_id').lean();
      assert.ok(previousLastWallet);
      const heavyPartnerId = new mongoose.Types.ObjectId();
      const heavyWallet = await WalletModel.create({
        partnerId: heavyPartnerId,
        balancePaise: 0,
        heldPaise: 0,
        currency: 'INR',
        status: 'active',
      });
      const heavyReferenceId = new mongoose.Types.ObjectId();
      await LedgerEntryModel.insertMany(
        Array.from({ length: 501 }, (_, index) => ({
          partnerId: heavyPartnerId,
          walletId: heavyWallet._id,
          type: 'credit' as const,
          amountPaise: 1,
          balanceAfterPaise: index + 1,
          referenceType: 'order' as const,
          referenceId: heavyReferenceId,
          idempotencyKey: `reconciliation-entry-cap-${index}-${randomUUID()}`,
          description: 'Synthetic entry-cap fixture',
          createdBy: finance._id,
          createdAt: new Date(Date.now() + index),
        })),
      );
      const boundedEntries = await request(http)
        .post(`${base}/run`)
        .set('x-test-session', 'finance')
        .send({ afterWalletId: String(previousLastWallet._id) })
        .expect(201);
      assert.equal(boundedEntries.body.scannedLedgerEntries, 500);
      assert.equal(boundedEntries.body.entryLimitReached, true);
      assert.deepEqual(boundedEntries.body.incompleteWalletIds, [String(heavyWallet._id)]);
      assert.equal(boundedEntries.body.walletResults[0]?.derivedBalancePaise, null);
      assert.equal(boundedEntries.body.continuation, String(heavyWallet._id));

      const previousHeavyWallet = await WalletModel.findOne()
        .sort({ _id: -1 })
        .select('_id')
        .lean();
      assert.ok(previousHeavyWallet);
      await WalletModel.insertMany(
        Array.from({ length: 251 }, () => ({
          partnerId: new mongoose.Types.ObjectId(),
          balancePaise: 1,
          heldPaise: 1,
          currency: 'INR' as const,
          status: 'active' as const,
        })),
      );
      const boundedAlerts = await request(http)
        .post(`${base}/run`)
        .set('x-test-session', 'finance')
        .send({ afterWalletId: String(previousHeavyWallet._id) })
        .expect(201);
      assert.equal(boundedAlerts.body.alertCount, 500);
      assert.equal(boundedAlerts.body.alertLimitReached, true);
      assert.ok(boundedAlerts.body.incompleteWalletIds.length > 0);
      assert.equal(boundedAlerts.body.continuation, boundedAlerts.body.incompleteWalletIds[0]);
    } finally {
      await app?.close();
      await mongoose.disconnect();
    }
  },
);
