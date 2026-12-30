import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { Module } from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { NestFactory } from '@nestjs/core';
import mongoose from 'mongoose';
import type { NextFunction, Request as ExpressRequest, Response as ExpressResponse } from 'express';
import request from 'supertest';

const testUri = process.env.MONGODB_TEST_URI;

test(
  'partner wallet endpoint requires wallet.read and exposes only the authenticated partner wallet',
  { skip: testUri ? false : 'Set MONGODB_TEST_URI to a test-only MongoDB replica set.' },
  async () => {
    if (!testUri) throw new Error('MONGODB_TEST_URI is required.');
    const parsedUri = new URL(testUri);
    assert.match(parsedUri.pathname, /(?:^|_)test(?:_|$)/i);
    parsedUri.pathname = `/crm_test_wallet_${randomUUID().replaceAll('-', '')}`;

    const [
      { WalletController },
      { WalletService },
      { WALLET_OBJECT_STORAGE },
      { WalletRepository },
      { LedgerRepository },
      { LedgerService },
      { PermissionGuard },
      { SessionService },
      { PartnersRepository },
      { AuditService },
      { EmailOutboxRepository },
      { RoleModel, UserModel },
      { PartnerModel, PartnerUserModel },
      { WalletModel },
      { LedgerEntryModel },
    ] = await Promise.all([
      import('../src/modules/wallet/wallet.controller'),
      import('../src/modules/wallet/wallet.service'),
      import('../src/modules/wallet/wallet.service'),
      import('../src/modules/wallet/wallet.repository'),
      import('../src/modules/wallet/ledger.repository'),
      import('../src/modules/wallet/ledger.service'),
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

    const sessions = new Map<string, { userId: string; kind: 'partner' }>();
    let app: Awaited<ReturnType<typeof NestFactory.create>> | undefined;
    try {
      await mongoose.connect(parsedUri.toString());
      await Promise.all([
        RoleModel.init(),
        UserModel.init(),
        PartnerModel.init(),
        PartnerUserModel.init(),
        WalletModel.init(),
        LedgerEntryModel.init(),
      ]);

      const walletRole = await RoleModel.create({
        key: `wallet-reader-${randomUUID()}`,
        name: 'Wallet reader',
        kind: 'partner',
        permissions: ['wallet.read'],
        system: false,
      });
      const limitedRole = await RoleModel.create({
        key: `wallet-limited-${randomUUID()}`,
        name: 'Wallet limited',
        kind: 'partner',
        permissions: [],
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
          code: `WAL-${randomUUID().slice(0, 8)}`,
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
        return { user, partner };
      };

      const owner = await createPartner(walletRole._id, 'Wallet owner');
      const limited = await createPartner(limitedRole._id, 'Limited owner');
      const outside = await createPartner(walletRole._id, 'Outside owner');
      await WalletModel.create({
        partnerId: owner.partner._id,
        balancePaise: 12345,
        heldPaise: 450,
        currency: 'INR',
        status: 'active',
      });
      await WalletModel.create({
        partnerId: outside.partner._id,
        balancePaise: 998877,
        heldPaise: 0,
        currency: 'INR',
        status: 'active',
      });
      await LedgerEntryModel.create([
        {
          partnerId: owner.partner._id,
          walletId: (await WalletModel.findOne({ partnerId: owner.partner._id }))!._id,
          type: 'credit',
          amountPaise: 2000,
          balanceAfterPaise: 12345,
          referenceType: 'topup',
          referenceId: new mongoose.Types.ObjectId(),
          idempotencyKey: `wallet-ledger-owner-${randomUUID()}`,
          description: 'Partner opening credit',
          createdBy: owner.user._id,
          createdAt: new Date('2026-11-28T00:00:00.000Z'),
        },
        {
          partnerId: outside.partner._id,
          walletId: (await WalletModel.findOne({ partnerId: outside.partner._id }))!._id,
          type: 'debit',
          amountPaise: 999,
          balanceAfterPaise: 997878,
          referenceType: 'order',
          referenceId: new mongoose.Types.ObjectId(),
          idempotencyKey: `wallet-ledger-outside-${randomUUID()}`,
          description: 'Outside partner entry',
          createdBy: outside.user._id,
          createdAt: new Date('2026-11-28T00:00:01.000Z'),
        },
      ]);

      const ownerSession = 'wallet-owner-session';
      const limitedSession = 'wallet-limited-session';
      sessions.set(ownerSession, { userId: String(owner.user._id), kind: 'partner' });
      sessions.set(limitedSession, { userId: String(limited.user._id), kind: 'partner' });

      class WalletTestModule {}
      Module({
        controllers: [WalletController],
        providers: [
          WalletService,
          WalletRepository,
          LedgerRepository,
          LedgerService,
          PartnersRepository,
          AuditService,
          EmailOutboxRepository,
          PermissionGuard,
          Reflector,
          { provide: APP_GUARD, useExisting: PermissionGuard },
          { provide: WALLET_OBJECT_STORAGE, useValue: { send: async () => undefined } },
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
      })(WalletTestModule);

      app = await NestFactory.create(WalletTestModule, { logger: false });
      app.use((req: ExpressRequest, _res: ExpressResponse, next: NextFunction) => {
        (req as ExpressRequest & { ip: string }).ip = '198.51.100.19';
        next();
      });
      app.setGlobalPrefix('api');
      await app.init();
      const http = app.getHttpServer();

      await request(http).get('/api/v1/partner/wallet').expect(401);
      const walletResponse = await request(http)
        .get(`/api/v1/partner/wallet?partnerId=${String(outside.partner._id)}`)
        .set('x-test-session', ownerSession)
        .expect(200);
      assert.equal(walletResponse.body.wallet.partnerId, String(owner.partner._id));
      assert.equal(walletResponse.body.wallet.balancePaise, 12345);
      assert.equal(walletResponse.body.wallet.heldPaise, 450);
      assert.equal(walletResponse.body.wallet.currency, 'INR');
      await request(http)
        .get('/api/v1/partner/wallet')
        .set('x-test-session', limitedSession)
        .expect(403);
      await request(http)
        .get('/api/v1/partner/wallet')
        .set('x-test-session', ownerSession)
        .expect(200);

      const statement = await request(http)
        .get('/api/v1/partner/wallet/ledger?page=1&pageSize=1&type=credit&q=opening')
        .set('x-test-session', ownerSession)
        .expect(200);
      assert.equal(statement.body.total, 1);
      assert.equal(statement.body.items.length, 1);
      assert.equal(statement.body.items[0].amountPaise, 2000);
      assert.equal(String(statement.body.items[0].partnerId), String(owner.partner._id));
      assert.equal('createdBy' in statement.body.items[0], false);
      assert.equal('idempotencyKey' in statement.body.items[0], false);
      const outsideStatement = await request(http)
        .get('/api/v1/partner/wallet/ledger')
        .set('x-test-session', ownerSession)
        .expect(200);
      assert.equal(outsideStatement.body.total, 1);
      await request(http)
        .get('/api/v1/partner/wallet/ledger?type=invalid')
        .set('x-test-session', ownerSession)
        .expect(400);

      const { user: noWalletUser } = await createPartner(walletRole._id, 'No wallet owner');
      const noWalletSession = 'wallet-missing-session';
      sessions.set(noWalletSession, { userId: String(noWalletUser._id), kind: 'partner' });
      await request(http)
        .get('/api/v1/partner/wallet')
        .set('x-test-session', noWalletSession)
        .expect(404);
    } finally {
      await app?.close();
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  },
);
