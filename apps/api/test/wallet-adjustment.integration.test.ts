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
  'wallet adjustments are permissioned, maker-checker, integer-paise, idempotent, atomic and audited',
  { skip: testUri ? false : 'Set MONGODB_TEST_URI to a test-only MongoDB replica set.' },
  async () => {
    if (!testUri) throw new Error('MONGODB_TEST_URI is required.');
    const parsedUri = new URL(testUri);
    assert.match(parsedUri.pathname, /(?:^|_)test(?:_|$)/i);
    const databaseName = `crm_test_wadj_${randomUUID().replaceAll('-', '').slice(0, 20)}`;
    const immutableDatabaseName = `${databaseName}_immutable`;
    process.env.MONGODB_IMMUTABLE_DATABASE = immutableDatabaseName;
    parsedUri.pathname = `/${databaseName}`;

    const [
      { AdminWalletAdjustmentsController },
      { WalletAdjustmentService },
      { WalletAdjustmentRepository },
      { WalletAdjustmentModel },
      { WalletRepository },
      { WalletModel },
      { LedgerRepository },
      { LedgerService },
      { LedgerEntryModel },
      { PermissionGuard },
      { SessionService },
      { PartnersRepository },
      { AuditService },
      { EmailOutboxRepository },
      { AuditModel, EmailOutboxModel, RoleModel, UserModel },
      { PartnerModel, PartnerUserModel },
    ] = await Promise.all([
      import('../src/modules/wallet/admin-wallet-adjustments.controller'),
      import('../src/modules/wallet/wallet-adjustment.service'),
      import('../src/modules/wallet/wallet-adjustment.repository'),
      import('../src/modules/wallet/wallet-adjustment.models'),
      import('../src/modules/wallet/wallet.repository'),
      import('../src/modules/wallet/models'),
      import('../src/modules/wallet/ledger.repository'),
      import('../src/modules/wallet/ledger.service'),
      import('../src/modules/wallet/ledger.models'),
      import('../src/modules/identity/permission.guard'),
      import('../src/modules/identity/session.service'),
      import('../src/modules/partners/partners.repository'),
      import('../src/modules/identity/audit.service'),
      import('../src/modules/notifications/email-outbox.repository'),
      import('../src/modules/identity/models'),
      import('../src/modules/partners/models'),
    ]);
    const decisionMigration =
      require('../migrations/202611300020-wallet-adjustment-decision-invariant.js') as {
        up(db: NonNullable<typeof mongoose.connection.db>): Promise<void>;
      };
    const walletMigrations = [
      require('../migrations/202611300018-wallet-adjustments.js'),
      require('../migrations/202611300019-wallet-adjustment-rejections.js'),
      decisionMigration,
    ] as Array<{ up(db: NonNullable<typeof mongoose.connection.db>): Promise<void> }>;

    const sessions = new Map<string, { userId: string; kind: 'partner' | 'admin' }>();
    let app: Awaited<ReturnType<typeof NestFactory.create>> | undefined;
    try {
      await mongoose.connect(parsedUri.toString());
      await Promise.all([
        AuditModel.init(),
        EmailOutboxModel.init(),
        RoleModel.init(),
        UserModel.init(),
        PartnerModel.init(),
        PartnerUserModel.init(),
        WalletModel.init(),
        WalletAdjustmentModel.init(),
        LedgerEntryModel.init(),
      ]);
      if (!mongoose.connection.db)
        throw new Error('Mongo test connection is missing its database.');
      for (const migration of walletMigrations) await migration.up(mongoose.connection.db);

      const adjustRole = await RoleModel.create({
        key: `wallet-adjust-${randomUUID()}`,
        name: 'Wallet adjustment finance',
        kind: 'admin',
        permissions: ['wallet.adjust'],
        system: false,
      });
      const limitedRole = await RoleModel.create({
        key: `wallet-adjust-limited-${randomUUID()}`,
        name: 'Wallet adjustment limited',
        kind: 'admin',
        permissions: ['wallet.read'],
        system: false,
      });
      const partnerRole = await RoleModel.create({
        key: `wallet-adjust-partner-${randomUUID()}`,
        name: 'Wallet adjustment partner',
        kind: 'partner',
        permissions: ['wallet.read'],
        system: false,
      });
      const createAdmin = async (roleId: mongoose.Types.ObjectId, label: string) =>
        UserModel.create({
          email: `${label}-${randomUUID()}@example.test`,
          name: label,
          passwordHash: 'not-used-by-test-session',
          kind: 'admin',
          status: 'active',
          roleIds: [roleId],
          totpEnabled: true,
          failedLogins: 0,
        });
      const requester = await createAdmin(adjustRole._id, 'Adjustment requester');
      const approver = await createAdmin(adjustRole._id, 'Adjustment approver');
      const limitedAdmin = await createAdmin(limitedRole._id, 'Adjustment limited');
      const partnerUser = await UserModel.create({
        email: `wallet-adjust-partner-${randomUUID()}@example.test`,
        name: 'Adjustment partner',
        passwordHash: 'not-used-by-test-session',
        kind: 'partner',
        status: 'active',
        roleIds: [partnerRole._id],
        totpEnabled: true,
        failedLogins: 0,
      });
      const makePartner = async (
        owner: typeof partnerUser,
        name: string,
        balancePaise = 50_000,
      ) => {
        const partner = await PartnerModel.create({
          code: `ADJ-${randomUUID().slice(0, 8)}`,
          path: [],
          tier: 'retailer',
          status: 'active',
          applicationId: new mongoose.Types.ObjectId(),
          ownerUserId: owner._id,
          businessName: name,
          legalType: 'Sole proprietorship',
          mobile: '+919876543210',
          email: owner.email,
          city: 'New Delhi',
          state: 'Delhi',
          pin: '110001',
        });
        partner.path = [partner._id];
        await partner.save();
        await PartnerUserModel.create({
          partnerId: partner._id,
          userId: owner._id,
          role: 'owner',
          staffPermissions: [],
          status: 'active',
        });
        const wallet = await WalletModel.create({
          partnerId: partner._id,
          balancePaise,
          heldPaise: 0,
          currency: 'INR',
          status: 'active',
        });
        return { partner, wallet };
      };
      const target = await makePartner(partnerUser, 'Adjustment target');
      const otherOwner = await UserModel.create({
        email: `wallet-adjust-other-${randomUUID()}@example.test`,
        name: 'Other partner',
        passwordHash: 'not-used-by-test-session',
        kind: 'partner',
        status: 'active',
        roleIds: [partnerRole._id],
        totpEnabled: true,
        failedLogins: 0,
      });
      const other = await makePartner(otherOwner, 'Other partner');
      await assert.rejects(
        WalletAdjustmentModel.collection.insertOne({
          _id: new mongoose.Types.ObjectId(),
          partnerId: target.partner._id,
          walletId: target.wallet._id,
          direction: 'credit',
          reasonCode: 'manual_credit',
          amountPaise: 2_500,
          note: 'Synthetic invalid rejected record.',
          status: 'rejected',
          requestedByUserId: requester._id,
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      );
      await assert.rejects(
        WalletAdjustmentModel.collection.insertOne({
          _id: new mongoose.Types.ObjectId(),
          partnerId: target.partner._id,
          walletId: target.wallet._id,
          direction: 'credit',
          reasonCode: 'manual_credit',
          amountPaise: 2_500,
          note: 'Synthetic invalid approved record.',
          status: 'approved',
          requestedByUserId: requester._id,
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      );
      sessions.set('requester', { userId: String(requester._id), kind: 'admin' });
      sessions.set('approver', { userId: String(approver._id), kind: 'admin' });
      sessions.set('limited', { userId: String(limitedAdmin._id), kind: 'admin' });
      sessions.set('partner', { userId: String(partnerUser._id), kind: 'partner' });

      class WalletAdjustmentTestModule {}
      Module({
        controllers: [AdminWalletAdjustmentsController],
        providers: [
          WalletAdjustmentService,
          WalletAdjustmentRepository,
          WalletRepository,
          LedgerRepository,
          LedgerService,
          PartnersRepository,
          AuditService,
          EmailOutboxRepository,
          PermissionGuard,
          Reflector,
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
      })(WalletAdjustmentTestModule);
      app = await NestFactory.create(WalletAdjustmentTestModule, { logger: false });
      app.use((req: ExpressRequest, _res: ExpressResponse, next: NextFunction) => {
        (req as ExpressRequest & { ip: string }).ip = '198.51.100.24';
        next();
      });
      app.setGlobalPrefix('api');
      await app.init();
      const http = app.getHttpServer();
      const base = '/api/v1/admin/wallet/adjustments';
      await request(http).get(base).expect(401);
      await request(http).get(base).set('x-test-session', 'partner').expect(403);
      await request(http).get(base).set('x-test-session', 'limited').expect(403);
      await request(http).post(base).set('x-test-session', 'partner').send({}).expect(403);
      await request(http).post(base).set('x-test-session', 'limited').send({}).expect(403);

      const invalid = await request(http)
        .post(base)
        .set('x-test-session', 'requester')
        .send({
          partnerId: String(target.partner._id),
          direction: 'debit',
          reasonCode: 'manual_debit',
          amountPaise: 1.5,
          note: 'Fractional paise is invalid.',
        });
      assert.equal(invalid.status, 400);
      const unscopedTarget = await request(http)
        .post(base)
        .set('x-test-session', 'requester')
        .send({
          partnerId: String(other.partner._id),
          direction: 'debit',
          reasonCode: 'manual_debit',
          amountPaise: 100,
          note: 'Synthetic other-partner target.',
        });
      assert.equal(unscopedTarget.status, 201, JSON.stringify(unscopedTarget.body));

      const debit = await request(http)
        .post(base)
        .set('x-test-session', 'requester')
        .send({
          partnerId: String(target.partner._id),
          direction: 'debit',
          reasonCode: 'manual_debit',
          amountPaise: 12_345,
          note: 'Correct a duplicate test credit.',
        })
        .expect(201);
      const adjustmentId = debit.body.adjustment.id as string;
      assert.equal(debit.body.adjustment.status, 'pending');
      assert.equal((await WalletModel.findById(target.wallet._id).lean())?.balancePaise, 50_000);
      await request(http)
        .post(`${base}/${adjustmentId}/approve`)
        .set('x-test-session', 'requester')
        .expect(403);

      const overdraft = await request(http)
        .post(base)
        .set('x-test-session', 'requester')
        .send({
          partnerId: String(target.partner._id),
          direction: 'debit',
          reasonCode: 'manual_debit',
          amountPaise: 50_001,
          note: 'This must remain pending after a rejected approval.',
        })
        .expect(201);
      const beforeOverdraftLedger = await LedgerEntryModel.countDocuments({
        partnerId: target.partner._id,
      });
      const overdraftResult = await request(http)
        .post(`${base}/${overdraft.body.adjustment.id}/approve`)
        .set('x-test-session', 'approver');
      assert.equal(overdraftResult.status, 409);
      assert.equal(overdraftResult.body.code, 'WALLET_ADJUSTMENT_INSUFFICIENT_BALANCE');
      assert.equal(
        (await WalletAdjustmentModel.findById(overdraft.body.adjustment.id).lean())?.status,
        'pending',
      );
      assert.equal((await WalletModel.findById(target.wallet._id).lean())?.balancePaise, 50_000);
      assert.equal(
        await LedgerEntryModel.countDocuments({ partnerId: target.partner._id }),
        beforeOverdraftLedger,
      );

      const audit = app.get(AuditService);
      const originalRecord = audit.record.bind(audit);
      audit.record = async () => {
        throw new Error('Injected adjustment audit failure.');
      };
      const auditFailure = await request(http)
        .post(`${base}/${adjustmentId}/approve`)
        .set('x-test-session', 'approver');
      assert.equal(auditFailure.status, 500);
      audit.record = originalRecord;
      assert.equal((await WalletAdjustmentModel.findById(adjustmentId).lean())?.status, 'pending');
      assert.equal((await WalletModel.findById(target.wallet._id).lean())?.balancePaise, 50_000);
      assert.equal(
        await LedgerEntryModel.countDocuments({
          referenceId: new mongoose.Types.ObjectId(adjustmentId),
        }),
        0,
      );

      const outbox = app.get(EmailOutboxRepository);
      const originalQueue = outbox.queueWalletAdjustmentNotice.bind(outbox);
      outbox.queueWalletAdjustmentNotice = async () => {
        throw new Error('Injected adjustment outbox failure.');
      };
      const outboxFailure = await request(http)
        .post(`${base}/${adjustmentId}/approve`)
        .set('x-test-session', 'approver');
      assert.equal(outboxFailure.status, 500);
      outbox.queueWalletAdjustmentNotice = originalQueue;
      assert.equal((await WalletAdjustmentModel.findById(adjustmentId).lean())?.status, 'pending');
      assert.equal((await WalletModel.findById(target.wallet._id).lean())?.balancePaise, 50_000);
      assert.equal(
        await LedgerEntryModel.countDocuments({
          referenceId: new mongoose.Types.ObjectId(adjustmentId),
        }),
        0,
      );
      assert.equal(
        await EmailOutboxModel.countDocuments({ template: 'wallet_adjustment_applied' }),
        0,
      );

      const approvals = await Promise.all([
        request(http).post(`${base}/${adjustmentId}/approve`).set('x-test-session', 'approver'),
        request(http).post(`${base}/${adjustmentId}/approve`).set('x-test-session', 'approver'),
      ]);
      assert.deepEqual(approvals.map((response) => response.status).sort(), [200, 201]);
      const successful = approvals.find((response) => response.status === 201)!;
      assert.equal(successful.body.adjustment.status, 'approved');
      assert.equal(successful.body.wallet.balancePaise, 37_655);
      assert.equal(successful.body.ledgerEntry.amountPaise, 12_345);
      assert.equal(successful.body.ledgerEntry.type, 'debit');
      assert.equal('idempotencyKey' in successful.body.ledgerEntry, false);
      assert.equal('createdBy' in successful.body.ledgerEntry, false);
      const replay = await request(http)
        .post(`${base}/${adjustmentId}/approve`)
        .set('x-test-session', 'approver')
        .expect(200);
      assert.equal(replay.body.ledgerEntry.id, successful.body.ledgerEntry.id);
      assert.equal(
        await LedgerEntryModel.countDocuments({
          referenceId: new mongoose.Types.ObjectId(adjustmentId),
        }),
        1,
      );
      assert.equal((await WalletModel.findById(target.wallet._id).lean())?.balancePaise, 37_655);
      const auditRecord = await AuditModel.findOne({
        action: 'wallet.adjustment_approved',
        entityId: adjustmentId,
      }).lean();
      assert.equal(String(auditRecord?.actorUserId), String(approver._id));
      assert.equal(auditRecord?.after?.amountPaise, 12_345);
      assert.equal(auditRecord?.after?.reasonCode, 'manual_debit');
      assert.equal('note' in (auditRecord?.after ?? {}), false);
      const notice = await EmailOutboxModel.findOne({
        template: 'wallet_adjustment_applied',
        to: partnerUser.email,
      }).lean();
      assert.ok(notice);
      assert.equal('note' in (notice.variables ?? {}), false);
      assert.equal('reference' in (notice.variables ?? {}), false);

      const persistedLedgerEntry = await LedgerEntryModel.findOne({
        referenceId: new mongoose.Types.ObjectId(adjustmentId),
      }).lean();
      assert.equal(persistedLedgerEntry?.idempotencyKey, `wallet-adjustment:${adjustmentId}`);

      const rejectedRequest = await request(http)
        .post(base)
        .set('x-test-session', 'requester')
        .send({
          partnerId: String(target.partner._id),
          direction: 'credit',
          reasonCode: 'correction',
          amountPaise: 500,
          note: 'Duplicate line found before approval',
        })
        .expect(201);
      const rejectedId = rejectedRequest.body.adjustment.id as string;
      await request(http)
        .post(`${base}/${rejectedId}/reject`)
        .set('x-test-session', 'partner')
        .send({ reason: 'Not allowed.' })
        .expect(403);
      await request(http)
        .post(`${base}/${rejectedId}/reject`)
        .set('x-test-session', 'limited')
        .send({ reason: 'Not allowed.' })
        .expect(403);
      await request(http)
        .post(`${base}/${rejectedId}/reject`)
        .set('x-test-session', 'requester')
        .send({ reason: 'Submitted by maker' })
        .expect(403);
      const auditBeforeRejection = app.get(AuditService);
      const originalRejectionRecord = auditBeforeRejection.record.bind(auditBeforeRejection);
      auditBeforeRejection.record = async () => {
        throw new Error('Injected rejection audit failure.');
      };
      const failedRejection = await request(http)
        .post(`${base}/${rejectedId}/reject`)
        .set('x-test-session', 'approver')
        .send({ reason: 'Temporary audit failure.' });
      assert.equal(failedRejection.status, 500);
      auditBeforeRejection.record = originalRejectionRecord;
      assert.equal((await WalletAdjustmentModel.findById(rejectedId).lean())?.status, 'pending');
      const rejected = await request(http)
        .post(`${base}/${rejectedId}/reject`)
        .set('x-test-session', 'approver')
        .send({ reason: 'Duplicate request; no funds were posted.' })
        .expect(201);
      assert.equal(rejected.body.adjustment.status, 'rejected');
      assert.equal(
        rejected.body.adjustment.decisionNote,
        'Duplicate request; no funds were posted.',
      );
      assert.equal(rejected.body.wallet, undefined);
      assert.equal((await WalletModel.findById(target.wallet._id).lean())?.balancePaise, 37_655);
      assert.equal(
        await LedgerEntryModel.countDocuments({
          referenceId: new mongoose.Types.ObjectId(rejectedId),
        }),
        0,
      );
      const rejectionAudit = await AuditModel.findOne({
        action: 'wallet.adjustment_rejected',
        entityId: rejectedId,
      }).lean();
      assert.equal(String(rejectionAudit?.actorUserId), String(approver._id));
      assert.equal(rejectionAudit?.after?.status, 'rejected');
      assert.equal(rejectionAudit?.after?.direction, 'credit');
      assert.equal(rejectionAudit?.after?.reasonCode, 'correction');
      assert.equal(rejectionAudit?.after?.amountPaise, 500);
      assert.equal('decisionNote' in (rejectionAudit?.after ?? {}), false);
      await request(http)
        .post(`${base}/${rejectedId}/approve`)
        .set('x-test-session', 'approver')
        .expect(409);

      const filtered = await request(http)
        .get(`${base}?partnerId=${String(target.partner._id)}`)
        .set('x-test-session', 'requester')
        .expect(200);
      assert.equal(filtered.body.total, 3);
      assert.ok(
        filtered.body.items.every(
          (item: { partnerId: string }) => item.partnerId === String(target.partner._id),
        ),
      );
      const rejectedFilter = await request(http)
        .get(`${base}?partnerId=${String(target.partner._id)}&status=rejected`)
        .set('x-test-session', 'requester')
        .expect(200);
      assert.equal(rejectedFilter.body.total, 1);
      assert.equal(rejectedFilter.body.items[0]?.status, 'rejected');
      await request(http)
        .get(`${base}?partnerId=${String(other.partner._id)}`)
        .set('x-test-session', 'requester')
        .expect(200)
        .expect((response) => assert.equal(response.body.total, 1));

      const stressOwner = await UserModel.create({
        email: `wallet-adjust-stress-${randomUUID()}@example.test`,
        name: 'Stress-test partner',
        passwordHash: 'not-used-by-test-session',
        kind: 'partner',
        status: 'active',
        roleIds: [partnerRole._id],
        totpEnabled: true,
        failedLogins: 0,
      });
      const stress = await makePartner(stressOwner, 'Parallel debit target', 0);
      const openingRequest = await request(http)
        .post(base)
        .set('x-test-session', 'requester')
        .send({
          partnerId: String(stress.partner._id),
          direction: 'credit',
          reasonCode: 'manual_credit',
          amountPaise: 10_000,
          note: 'Synthetic opening balance for concurrency verification.',
        })
        .expect(201);
      await request(http)
        .post(`${base}/${openingRequest.body.adjustment.id}/approve`)
        .set('x-test-session', 'approver')
        .expect(201);
      const debitRequests = await Promise.all(
        Array.from({ length: 100 }, (_, index) =>
          request(http)
            .post(base)
            .set('x-test-session', 'requester')
            .send({
              partnerId: String(stress.partner._id),
              direction: 'debit',
              reasonCode: 'manual_debit',
              amountPaise: 100,
              note: `Synthetic parallel debit ${index + 1}.`,
            })
            .then((response) => {
              assert.equal(response.status, 201, response.text);
              return response.body.adjustment.id as string;
            }),
        ),
      );
      const debitResults = await Promise.all(
        debitRequests.map((adjustmentId) =>
          request(http).post(`${base}/${adjustmentId}/approve`).set('x-test-session', 'approver'),
        ),
      );
      assert.ok(debitResults.every((response) => response.status === 201));
      assert.equal((await WalletModel.findById(stress.wallet._id).lean())?.balancePaise, 0);
      const stressEntries = await LedgerEntryModel.find({ partnerId: stress.partner._id }).lean();
      assert.equal(stressEntries.length, 101);
      assert.ok(stressEntries.every((entry) => entry.balanceAfterPaise >= 0));
      assert.equal(
        stressEntries.reduce(
          (balance, entry) =>
            balance + (entry.type === 'credit' ? entry.amountPaise : -entry.amountPaise),
          0,
        ),
        0,
      );
    } finally {
      await app?.close();
      await mongoose.connection.dropDatabase();
      await mongoose.connection.useDb(immutableDatabaseName).dropDatabase();
      await mongoose.disconnect();
    }
  },
);
