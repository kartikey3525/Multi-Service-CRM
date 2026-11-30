import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import {
  DeleteObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { Module } from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { NestFactory } from '@nestjs/core';
import mongoose from 'mongoose';
import type { NextFunction, Request as ExpressRequest, Response as ExpressResponse } from 'express';
import request from 'supertest';

const testUri = process.env.MONGODB_TEST_URI;
const bucket = process.env.S3_BUCKET ?? 'crm-private-files';
const storage = new S3Client({
  endpoint: process.env.S3_ENDPOINT ?? 'http://storage:9000',
  region: process.env.S3_REGION ?? 'us-east-1',
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY ?? 'local-development-only',
    secretAccessKey: process.env.S3_SECRET_KEY ?? 'local-development-only',
  },
});

test(
  'partner top-up requests store private proof and expose only scoped request metadata',
  { skip: testUri ? false : 'Set MONGODB_TEST_URI to a test-only MongoDB replica set.' },
  async () => {
    if (!testUri) throw new Error('MONGODB_TEST_URI is required.');
    const parsedUri = new URL(testUri);
    assert.match(parsedUri.pathname, /(?:^|_)test(?:_|$)/i);
    const databaseName = `crm_test_wtu_${randomUUID().replaceAll('-', '').slice(0, 20)}`;
    const immutableDatabaseName = `${databaseName}_immutable`;
    process.env.MONGODB_IMMUTABLE_DATABASE = immutableDatabaseName;
    parsedUri.pathname = `/${databaseName}`;

    const [
      { AdminWalletTopupsController },
      { AdminLedgerController },
      { WalletController },
      { WalletService },
      { WalletRepository },
      { WALLET_OBJECT_STORAGE },
      { PermissionGuard },
      { SessionService },
      { PartnersRepository },
      { AuditService },
      { EmailOutboxRepository },
      { AuditModel, EmailOutboxModel, RoleModel, UserModel },
      { PartnerModel, PartnerUserModel },
      { WalletModel, TopupModel },
      { LedgerEntryModel },
    ] = await Promise.all([
      import('../src/modules/wallet/admin-wallet-topups.controller'),
      import('../src/modules/wallet/admin-ledger.controller'),
      import('../src/modules/wallet/wallet.controller'),
      import('../src/modules/wallet/wallet.service'),
      import('../src/modules/wallet/wallet.repository'),
      import('../src/modules/wallet/wallet.service'),
      import('../src/modules/identity/permission.guard'),
      import('../src/modules/identity/session.service'),
      import('../src/modules/partners/partners.repository'),
      import('../src/modules/identity/audit.service'),
      import('../src/modules/notifications/email-outbox.repository'),
      import('../src/modules/identity/models'),
      import('../src/modules/partners/models'),
      import('../src/modules/wallet/models'),
      import('../src/modules/wallet/ledger.models'),
    ]);

    const sessions = new Map<string, { userId: string; kind: 'partner' | 'admin' }>();
    const uploadedKeys: string[] = [];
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
        TopupModel.init(),
        LedgerEntryModel.init(),
      ]);

      const requestRole = await RoleModel.create({
        key: `topup-request-${randomUUID()}`,
        name: 'Top-up requester',
        kind: 'partner',
        permissions: ['wallet.read', 'wallet.topup_request'],
        system: false,
      });
      const limitedRole = await RoleModel.create({
        key: `topup-limited-${randomUUID()}`,
        name: 'Top-up limited',
        kind: 'partner',
        permissions: ['wallet.read'],
        system: false,
      });
      const financeRole = await RoleModel.create({
        key: `topup-finance-${randomUUID()}`,
        name: 'Top-up finance reviewer',
        kind: 'admin',
        permissions: ['wallet.topup_approve'],
        system: false,
      });
      const limitedAdminRole = await RoleModel.create({
        key: `topup-admin-limited-${randomUUID()}`,
        name: 'Top-up limited admin',
        kind: 'admin',
        permissions: ['wallet.read'],
        system: false,
      });

      const createPartner = async (roleId: mongoose.Types.ObjectId, label: string) => {
        const user = await UserModel.create({
          email: `${label}-${randomUUID()}@example.test`,
          name: label,
          passwordHash: 'not-used-by-test-session',
          kind: 'partner',
          status: 'active',
          roleIds: [roleId],
          totpEnabled: true,
          failedLogins: 0,
        });
        const partner = await PartnerModel.create({
          code: `TOP-${randomUUID().slice(0, 8)}`,
          path: [],
          tier: 'retailer',
          status: 'active',
          applicationId: new mongoose.Types.ObjectId(),
          ownerUserId: user._id,
          businessName: label,
          legalType: 'Sole proprietorship',
          mobile: '+919876543210',
          email: user.email,
          city: 'New Delhi',
          state: 'Delhi',
          pin: '110001',
        });
        partner.path = [partner._id];
        await partner.save();
        await PartnerUserModel.create({
          partnerId: partner._id,
          userId: user._id,
          role: 'owner',
          staffPermissions: [],
          status: 'active',
        });
        const wallet = await WalletModel.create({
          partnerId: partner._id,
          balancePaise: 98765,
          heldPaise: 0,
          currency: 'INR',
          status: 'active',
        });
        return { user, partner, wallet };
      };

      const owner = await createPartner(requestRole._id, 'Top-up owner');
      const limited = await createPartner(limitedRole._id, 'Limited owner');
      const outside = await createPartner(requestRole._id, 'Outside owner');
      const noWallet = await createPartner(requestRole._id, 'No-wallet owner');
      await WalletModel.deleteOne({ _id: noWallet.wallet._id });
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
      const financeAdmin = await createAdmin(financeRole._id, 'Top-up finance');
      const limitedAdmin = await createAdmin(limitedAdminRole._id, 'Limited admin');
      await LedgerEntryModel.create({
        partnerId: owner.partner._id,
        walletId: owner.wallet._id,
        type: 'credit',
        amountPaise: 98765,
        balanceAfterPaise: 98765,
        referenceType: 'adjustment',
        referenceId: new mongoose.Types.ObjectId(),
        idempotencyKey: `test-opening-balance-${randomUUID()}`,
        description: 'Synthetic opening balance for wallet reconciliation test',
        createdBy: financeAdmin._id,
        createdAt: new Date('2026-11-27T00:00:00.000Z'),
      });
      const ownerSession = 'topup-owner-session';
      const limitedSession = 'topup-limited-session';
      const noWalletSession = 'topup-no-wallet-session';
      const financeSession = 'topup-finance-session';
      const limitedAdminSession = 'topup-limited-admin-session';
      sessions.set(ownerSession, { userId: String(owner.user._id), kind: 'partner' });
      sessions.set(limitedSession, { userId: String(limited.user._id), kind: 'partner' });
      sessions.set(noWalletSession, { userId: String(noWallet.user._id), kind: 'partner' });
      sessions.set(financeSession, { userId: String(financeAdmin._id), kind: 'admin' });
      sessions.set(limitedAdminSession, { userId: String(limitedAdmin._id), kind: 'admin' });

      class WalletTopupTestModule {}
      Module({
        controllers: [WalletController, AdminWalletTopupsController, AdminLedgerController],
        providers: [
          WalletService,
          WalletRepository,
          (await import('../src/modules/wallet/ledger.repository')).LedgerRepository,
          (await import('../src/modules/wallet/ledger.service')).LedgerService,
          PartnersRepository,
          AuditService,
          EmailOutboxRepository,
          PermissionGuard,
          Reflector,
          { provide: APP_GUARD, useExisting: PermissionGuard },
          {
            provide: WALLET_OBJECT_STORAGE,
            useValue: {
              send: async (command: unknown) => {
                if (command instanceof PutObjectCommand && command.input.Key)
                  uploadedKeys.push(command.input.Key);
                return storage.send(command as never);
              },
            } as unknown as S3Client,
          },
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
      })(WalletTopupTestModule);

      app = await NestFactory.create(WalletTopupTestModule, { logger: false });
      app.use((req: ExpressRequest, _res: ExpressResponse, next: NextFunction) => {
        (req as ExpressRequest & { ip: string }).ip = '198.51.100.23';
        next();
      });
      app.setGlobalPrefix('api');
      await app.init();
      const http = app.getHttpServer();

      const ledgerUrl = '/api/v1/admin/ledger';
      const ledgerEntries = [
        {
          partnerId: owner.partner._id,
          walletId: owner.wallet._id,
          type: 'credit' as const,
          amountPaise: 1250,
          balanceAfterPaise: 100015,
          referenceType: 'adjustment' as const,
          referenceId: new mongoose.Types.ObjectId(),
          idempotencyKey: `m410-owner-${randomUUID()}`,
          description: 'M4-10 owner finance credit',
          createdBy: financeAdmin._id,
          createdAt: new Date('2026-11-28T00:00:00.000Z'),
        },
        {
          partnerId: owner.partner._id,
          walletId: owner.wallet._id,
          type: 'debit' as const,
          amountPaise: 1250,
          balanceAfterPaise: 98765,
          referenceType: 'order' as const,
          referenceId: new mongoose.Types.ObjectId(),
          idempotencyKey: `m410-owner-debit-${randomUUID()}`,
          description: 'M4-10 owner finance debit',
          createdBy: financeAdmin._id,
          createdAt: new Date('2026-11-28T00:00:00.500Z'),
        },
        {
          partnerId: outside.partner._id,
          walletId: outside.wallet._id,
          type: 'debit' as const,
          amountPaise: 800,
          balanceAfterPaise: 97965,
          referenceType: 'order' as const,
          referenceId: new mongoose.Types.ObjectId(),
          idempotencyKey: `m410-outside-${randomUUID()}`,
          description: 'M4-10 outside partner debit',
          createdBy: financeAdmin._id,
          createdAt: new Date('2026-11-28T00:00:01.000Z'),
        },
      ];
      const insertedLedgerEntries = await Promise.all(
        ledgerEntries.map((entry) => LedgerEntryModel.create(entry)),
      );
      await request(http).get(ledgerUrl).expect(401);
      await request(http).get(ledgerUrl).set('x-test-session', ownerSession).expect(403);
      await request(http).get(ledgerUrl).set('x-test-session', financeSession).expect(403);
      const networkLedger = await request(http)
        .get(ledgerUrl)
        .set('x-test-session', limitedAdminSession)
        .expect(200);
      assert.equal(networkLedger.body.total, 4);
      assert.equal(networkLedger.body.items.length, 4);
      assert.ok(
        networkLedger.body.items.some(
          (entry: { partnerId: string }) => String(entry.partnerId) === String(owner.partner._id),
        ),
      );
      assert.ok(
        networkLedger.body.items.some(
          (entry: { partnerId: string }) => String(entry.partnerId) === String(outside.partner._id),
        ),
      );
      assert.equal('idempotencyKey' in networkLedger.body.items[0], false);
      assert.equal('createdBy' in networkLedger.body.items[0], false);
      const filteredLedger = await request(http)
        .get(
          `${ledgerUrl}?page=1&pageSize=1&partnerId=${String(owner.partner._id)}&type=credit&q=OWNER`,
        )
        .set('x-test-session', limitedAdminSession)
        .expect(200);
      assert.equal(filteredLedger.body.total, 1);
      assert.equal(filteredLedger.body.items.length, 1);
      assert.equal(String(filteredLedger.body.items[0].partnerId), String(owner.partner._id));
      const exactLedgerId = await request(http)
        .get(`${ledgerUrl}?q=${String(insertedLedgerEntries[0]!._id)}`)
        .set('x-test-session', limitedAdminSession)
        .expect(200);
      assert.equal(exactLedgerId.body.total, 1);
      assert.equal(String(exactLedgerId.body.items[0]._id), String(insertedLedgerEntries[0]!._id));
      const secondLedgerPage = await request(http)
        .get(`${ledgerUrl}?page=2&pageSize=1`)
        .set('x-test-session', limitedAdminSession)
        .expect(200);
      assert.equal(secondLedgerPage.body.total, 4);
      assert.equal(secondLedgerPage.body.page, 2);
      assert.equal(secondLedgerPage.body.items.length, 1);
      await request(http)
        .get(`${ledgerUrl}?page=0`)
        .set('x-test-session', limitedAdminSession)
        .expect(400);

      const proof = Buffer.from('%PDF-1.7\nprivate test proof\n%%EOF');
      await request(http)
        .post('/api/v1/partner/wallet/topups')
        .field('amountPaise', '1500')
        .field('paymentDate', '2026-11-28')
        .field('reference', 'UTR-NO-SESSION')
        .attach('file', proof, { filename: 'proof.pdf', contentType: 'application/pdf' })
        .expect(401);
      await request(http)
        .post('/api/v1/partner/wallet/topups')
        .set('x-test-session', limitedSession)
        .field('amountPaise', '1500')
        .field('paymentDate', '2026-11-28')
        .field('reference', 'UTR-NO-PERMISSION')
        .attach('file', proof, { filename: 'proof.pdf', contentType: 'application/pdf' })
        .expect(403);
      await request(http)
        .post('/api/v1/partner/wallet/topups')
        .set('x-test-session', ownerSession)
        .field('amountPaise', '15.5')
        .field('paymentDate', '2026-11-28')
        .field('reference', 'UTR-FRACTION')
        .attach('file', proof, { filename: 'proof.pdf', contentType: 'application/pdf' })
        .expect(400);
      await request(http)
        .post('/api/v1/partner/wallet/topups')
        .set('x-test-session', ownerSession)
        .field('amountPaise', '1500')
        .field('paymentDate', '2026-11-28')
        .field('reference', 'UTR-BAD-PDF')
        .attach('file', Buffer.from('not a pdf'), {
          filename: 'proof.pdf',
          contentType: 'application/pdf',
        })
        .expect(400);
      await request(http)
        .post('/api/v1/partner/wallet/topups')
        .set('x-test-session', noWalletSession)
        .field('amountPaise', '1500')
        .field('paymentDate', '2026-11-28')
        .field('reference', 'UTR-NO-WALLET')
        .attach('file', proof, { filename: 'proof.pdf', contentType: 'application/pdf' })
        .expect(404);

      const created = await request(http)
        .post('/api/v1/partner/wallet/topups')
        .set('x-test-session', ownerSession)
        .field('amountPaise', '1500')
        .field('paymentDate', '2026-11-28')
        .field('reference', '  UTR-PRIVATE-001  ')
        .attach('file', proof, { filename: 'proof.pdf', contentType: 'application/pdf' })
        .expect(201);
      assert.equal(created.body.topup.amountPaise, 1500);
      assert.equal(created.body.topup.reference, 'UTR-PRIVATE-001');
      assert.equal(created.body.topup.status, 'pending');
      assert.equal(created.body.topup.proof.contentType, 'application/pdf');
      assert.equal('proofFileKey' in created.body.topup, false);
      assert.equal(JSON.stringify(created.body).includes('http'), false);

      const stored = await TopupModel.findOne({ partnerId: owner.partner._id })
        .select('+proofFileKey')
        .lean();
      assert.ok(stored);
      assert.equal(stored.amountPaise, 1500);
      assert.equal(stored.reference, 'UTR-PRIVATE-001');
      assert.match(stored.proofFileKey, /^wallet-topups\//);
      assert.equal(stored.proofFileKey.includes('http'), false);
      const head = await storage.send(
        new HeadObjectCommand({ Bucket: bucket, Key: stored.proofFileKey }),
      );
      assert.equal(head.ContentType, 'application/pdf');

      const duplicateReference = await request(http)
        .post('/api/v1/partner/wallet/topups')
        .set('x-test-session', ownerSession)
        .field('amountPaise', '1500')
        .field('paymentDate', '2026-11-28')
        .field('reference', ' utr private 001 ')
        .attach('file', proof, { filename: 'duplicate.pdf', contentType: 'application/pdf' });
      assert.equal(duplicateReference.status, 409, JSON.stringify(duplicateReference.body));
      assert.equal(await TopupModel.countDocuments({ partnerId: owner.partner._id }), 1);

      await TopupModel.create({
        partnerId: outside.partner._id,
        walletId: outside.wallet._id,
        amountPaise: 2000,
        paymentDate: new Date('2026-11-28T00:00:00.000Z'),
        reference: 'OUTSIDE-REQUEST',
        referenceKey: 'outside-request',
        status: 'pending',
        proofFileKey: `wallet-topups/${String(outside.partner._id)}/outside.pdf`,
        proofContentType: 'application/pdf',
        proofSizeBytes: 10,
      });
      const history = await request(http)
        .get('/api/v1/partner/wallet/topups')
        .set('x-test-session', ownerSession)
        .expect(200);
      assert.equal(history.body.total, 1);
      assert.equal(history.body.items[0].reference, 'UTR-PRIVATE-001');
      assert.equal('proofFileKey' in history.body.items[0], false);
      assert.equal(await TopupModel.countDocuments({ partnerId: owner.partner._id }), 1);
      assert.equal(await TopupModel.countDocuments({ partnerId: outside.partner._id }), 1);
      assert.equal(await AuditModel.countDocuments({ action: 'wallet.topup_requested' }), 1);
      assert.equal((await WalletModel.findById(owner.wallet._id).lean())?.balancePaise, 98765);

      const queueUrl = '/api/v1/admin/wallet/topups';
      await request(http).get(queueUrl).expect(401);
      await request(http).get(queueUrl).set('x-test-session', ownerSession).expect(403);
      await request(http).get(queueUrl).set('x-test-session', limitedAdminSession).expect(403);
      const queue = await request(http)
        .get(`${queueUrl}?page=1&pageSize=1`)
        .set('x-test-session', financeSession)
        .expect(200);
      assert.equal(queue.body.total, 2);
      assert.equal(queue.body.page, 1);
      assert.equal(queue.body.pageSize, 1);
      assert.equal(queue.body.items.length, 1);
      assert.equal(queue.body.items[0].reference, 'UTR-PRIVATE-001');
      assert.equal('proofFileKey' in queue.body.items[0], false);
      assert.equal('proofUrl' in queue.body.items[0], false);
      const secondQueuePage = await request(http)
        .get(`${queueUrl}?page=2&pageSize=1`)
        .set('x-test-session', financeSession)
        .expect(200);
      assert.equal(secondQueuePage.body.total, 2);
      assert.equal(secondQueuePage.body.items[0].reference, 'OUTSIDE-REQUEST');
      await request(http)
        .get(`${queueUrl}?page=1&pageSize=51`)
        .set('x-test-session', financeSession)
        .expect(400);

      const proofUrl = `${queueUrl}/${String(stored._id)}/proof`;
      await request(http).get(proofUrl).expect(401);
      await request(http).get(proofUrl).set('x-test-session', ownerSession).expect(403);
      await request(http).get(proofUrl).set('x-test-session', limitedAdminSession).expect(403);
      const viewedProof = await request(http)
        .get(proofUrl)
        .set('x-test-session', financeSession)
        .expect(200);
      assert.equal(viewedProof.headers['content-type'], 'application/pdf');
      assert.match(String(viewedProof.headers['cache-control']), /private/);
      assert.match(String(viewedProof.headers['cache-control']), /no-store/);
      assert.equal(viewedProof.headers['x-content-type-options'], 'nosniff');
      assert.equal(viewedProof.body.toString(), proof.toString());
      await request(http).get(proofUrl).set('x-test-session', financeSession).expect(200);
      await request(http)
        .get(`${queueUrl}/${new mongoose.Types.ObjectId()}/proof`)
        .set('x-test-session', financeSession)
        .expect(404);
      assert.equal(await AuditModel.countDocuments({ action: 'wallet.topup_proof_viewed' }), 2);
      assert.equal(await TopupModel.countDocuments({ status: 'pending' }), 2);
      assert.equal((await WalletModel.findById(owner.wallet._id).lean())?.balancePaise, 98765);

      const audit = app.get(AuditService);
      const originalRecord = audit.record.bind(audit);
      audit.record = async () => {
        throw new Error('Injected audit persistence failure.');
      };
      await request(http)
        .post('/api/v1/partner/wallet/topups')
        .set('x-test-session', ownerSession)
        .field('amountPaise', '2500')
        .field('paymentDate', '2026-11-28')
        .field('reference', 'UTR-ROLLBACK-001')
        .attach('file', proof, { filename: 'rollback.pdf', contentType: 'application/pdf' })
        .expect(500);
      audit.record = originalRecord;
      const failedUploadKey = uploadedKeys.at(-1);
      assert.ok(failedUploadKey);
      await assert.rejects(
        storage.send(new HeadObjectCommand({ Bucket: bucket, Key: failedUploadKey })),
      );
      assert.equal(await TopupModel.countDocuments({ partnerId: owner.partner._id }), 1);
      assert.equal(await AuditModel.countDocuments({ action: 'wallet.topup_requested' }), 1);
      assert.equal((await WalletModel.findById(owner.wallet._id).lean())?.balancePaise, 98765);

      const rejectionUrl = `/api/v1/admin/wallet/topups/${String(stored._id)}/reject`;
      await request(http).post(rejectionUrl).send({ reason: 'Proof mismatch.' }).expect(401);
      await request(http)
        .post(rejectionUrl)
        .set('x-test-session', ownerSession)
        .send({ reason: 'Proof mismatch.' })
        .expect(403);
      await request(http)
        .post(rejectionUrl)
        .set('x-test-session', limitedAdminSession)
        .send({ reason: 'Proof mismatch.' })
        .expect(403);
      await request(http)
        .post(rejectionUrl)
        .set('x-test-session', financeSession)
        .send({ reason: '   ' })
        .expect(400);
      const emailOutbox = app.get(EmailOutboxRepository);
      const originalQueueRejection = emailOutbox.queueTopupRejection.bind(emailOutbox);
      emailOutbox.queueTopupRejection = async () => {
        throw new Error('Injected outbox persistence failure.');
      };
      await request(http)
        .post(rejectionUrl)
        .set('x-test-session', financeSession)
        .send({ reason: 'The proof does not match the transfer reference.' })
        .expect(500);
      emailOutbox.queueTopupRejection = originalQueueRejection;
      assert.equal((await TopupModel.findById(stored._id).lean())?.status, 'pending');
      assert.equal(await AuditModel.countDocuments({ action: 'wallet.topup_rejected' }), 0);
      assert.equal(await EmailOutboxModel.countDocuments({ template: 'wallet_topup_rejected' }), 0);
      const rejectionAttempts = await Promise.all([
        request(http)
          .post(rejectionUrl)
          .set('x-test-session', financeSession)
          .send({ reason: '  The proof does not match the transfer reference.  ' }),
        request(http)
          .post(rejectionUrl)
          .set('x-test-session', financeSession)
          .send({ reason: '  The proof does not match the transfer reference.  ' }),
      ]);
      assert.deepEqual(rejectionAttempts.map((attempt) => attempt.status).sort(), [201, 409]);
      await request(http)
        .post(`/api/v1/admin/wallet/topups/${new mongoose.Types.ObjectId()}/reject`)
        .set('x-test-session', financeSession)
        .send({ reason: 'Proof mismatch.' })
        .expect(404);
      const rejected = await TopupModel.findById(stored._id).lean();
      assert.equal(rejected?.status, 'rejected');
      assert.equal(rejected?.rejectionReason, 'The proof does not match the transfer reference.');
      assert.equal(await AuditModel.countDocuments({ action: 'wallet.topup_rejected' }), 1);
      const rejectionEmails = await EmailOutboxModel.find({
        to: owner.partner.email,
        template: 'wallet_topup_rejected',
      }).lean();
      assert.equal(rejectionEmails.length, 1);
      assert.equal(
        rejectionEmails[0]?.variables.reason,
        'The proof does not match the transfer reference.',
      );
      assert.equal(await TopupModel.countDocuments({ status: 'pending' }), 1);
      assert.equal((await WalletModel.findById(owner.wallet._id).lean())?.balancePaise, 98765);

      const approvalFixture = await TopupModel.create({
        partnerId: owner.partner._id,
        walletId: owner.wallet._id,
        amountPaise: 2751,
        paymentDate: new Date('2026-11-28T00:00:00.000Z'),
        reference: 'UTR-APPROVE-001',
        referenceKey: 'utrapprove001',
        status: 'pending',
        proofFileKey: `wallet-topups/${String(owner.partner._id)}/approval.pdf`,
        proofContentType: 'application/pdf',
        proofSizeBytes: proof.length,
      });
      const approvalUrl = `/api/v1/admin/wallet/topups/${String(approvalFixture._id)}/approve`;
      await request(http).post(approvalUrl).expect(401);
      await request(http).post(approvalUrl).set('x-test-session', ownerSession).expect(403);
      await request(http).post(approvalUrl).set('x-test-session', limitedAdminSession).expect(403);
      audit.record = async () => {
        throw new Error('Injected approval audit failure.');
      };
      await request(http).post(approvalUrl).set('x-test-session', financeSession).expect(500);
      audit.record = originalRecord;
      assert.equal((await TopupModel.findById(approvalFixture._id).lean())?.status, 'pending');
      assert.equal(await LedgerEntryModel.countDocuments({ referenceId: approvalFixture._id }), 0);
      assert.equal((await WalletModel.findById(owner.wallet._id).lean())?.balancePaise, 98765);
      const originalQueueApproval = emailOutbox.queueTopupApproval.bind(emailOutbox);
      emailOutbox.queueTopupApproval = async () => {
        throw new Error('Injected approval notice persistence failure.');
      };
      await request(http).post(approvalUrl).set('x-test-session', financeSession).expect(500);
      emailOutbox.queueTopupApproval = originalQueueApproval;
      assert.equal((await TopupModel.findById(approvalFixture._id).lean())?.status, 'pending');
      assert.equal(await LedgerEntryModel.countDocuments({ referenceId: approvalFixture._id }), 0);
      assert.equal(await AuditModel.countDocuments({ action: 'wallet.topup_approved' }), 0);
      assert.equal(await EmailOutboxModel.countDocuments({ template: 'wallet_topup_approved' }), 0);
      assert.equal((await WalletModel.findById(owner.wallet._id).lean())?.balancePaise, 98765);
      const approvalAttempts = await Promise.all([
        request(http).post(approvalUrl).set('x-test-session', financeSession),
        request(http).post(approvalUrl).set('x-test-session', financeSession),
      ]);
      assert.deepEqual(approvalAttempts.map((response) => response.status).sort(), [200, 201]);
      const approved = approvalAttempts.find((response) => response.status === 201)!;
      assert.equal(approved.body.topup.status, 'approved');
      assert.equal(approved.body.ledgerEntry.amountPaise, 2751);
      assert.equal(approved.body.wallet.balancePaise, 101516);
      const retriedApproval = await request(http)
        .post(approvalUrl)
        .set('x-test-session', financeSession)
        .expect(200);
      assert.equal(retriedApproval.body.ledgerEntry.id, approved.body.ledgerEntry.id);
      assert.equal((await TopupModel.findById(approvalFixture._id).lean())?.status, 'approved');
      assert.equal((await WalletModel.findById(owner.wallet._id).lean())?.balancePaise, 101516);
      assert.equal(await LedgerEntryModel.countDocuments({ referenceId: approvalFixture._id }), 1);
      const ownerLedger = await LedgerEntryModel.find({ partnerId: owner.partner._id }).lean();
      const reconciledPaise = ownerLedger.reduce(
        (total, entry) =>
          total + (entry.type === 'credit' ? entry.amountPaise : -entry.amountPaise),
        0,
      );
      assert.equal(reconciledPaise, 101516);
      assert.equal(await AuditModel.countDocuments({ action: 'wallet.topup_approved' }), 1);
      assert.equal(await EmailOutboxModel.countDocuments({ template: 'wallet_topup_approved' }), 1);
      const approvedQueue = await request(http)
        .get(`${queueUrl}?status=approved`)
        .set('x-test-session', financeSession)
        .expect(200);
      assert.equal(approvedQueue.body.total, 1);
      await request(http)
        .get(`${queueUrl}/${String(approvalFixture._id)}`)
        .set('x-test-session', financeSession)
        .expect(200)
        .expect((response) =>
          assert.equal(response.body.topup.partnerName, owner.partner.businessName),
        );
      await request(http)
        .get(`${queueUrl}/${String(approvalFixture._id)}`)
        .set('x-test-session', ownerSession)
        .expect(403);
    } finally {
      await app?.close();
      try {
        for (const key of uploadedKeys)
          await storage.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
      } catch {
        // A failed cleanup leaves only the unique test fixture object in private storage.
      }
      await mongoose.connection.dropDatabase();
      await mongoose.connection.useDb(immutableDatabaseName).dropDatabase();
      await mongoose.disconnect();
    }
  },
);
