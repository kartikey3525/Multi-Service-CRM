import 'reflect-metadata';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createHash, randomUUID } from 'node:crypto';
import test from 'node:test';
import { Module } from '@nestjs/common';
import { APP_GUARD, NestFactory, Reflector } from '@nestjs/core';
import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import type { CommissionEngineRepository as CommissionEngineRepositoryType } from '../src/modules/commissions/commission-engine.repository';
import type { WalletRepository as WalletRepositoryType } from '../src/modules/wallet/wallet.repository';
import type { LedgerRepository as LedgerRepositoryType } from '../src/modules/wallet/ledger.repository';
import type { PartnersRepository as PartnersRepositoryType } from '../src/modules/partners/partners.repository';

const testUri = process.env.MONGODB_TEST_URI;
const require = createRequire(__filename);
const migration = require('../migrations/202612010023-service-catalogue.js') as {
  up(db: NonNullable<typeof mongoose.connection.db>): Promise<void>;
};
const pricingMigration = require('../migrations/202612010024-service-pricing-approval.js') as {
  up(db: NonNullable<typeof mongoose.connection.db>): Promise<void>;
};
const orderMigration = require('../migrations/202612010025-order-drafts.js') as {
  up(db: NonNullable<typeof mongoose.connection.db>): Promise<void>;
};
const cancellationMigration = require('../migrations/202612010026-order-draft-cancellation.js') as {
  up(db: NonNullable<typeof mongoose.connection.db>): Promise<void>;
};
const assignmentMigration =
  require('../migrations/202612040029-order-assignment.js') as typeof holdMigration;
const holdMigration = require('../migrations/202612040028-order-holds.js') as {
  up(db: NonNullable<typeof mongoose.connection.db>): Promise<void>;
};
const statusLinkMigration = require('../migrations/202612020027-order-status-links.js') as {
  up(db: NonNullable<typeof mongoose.connection.db>): Promise<void>;
};
const queryMigration = require('../migrations/202612040031-order-query.js') as typeof holdMigration;
const resumeMigration =
  require('../migrations/202612040032-order-resume.js') as typeof holdMigration;
const completionMigration =
  require('../migrations/202612050028-order-completion.js') as typeof holdMigration;
const commissionValidatorMigration =
  require('../migrations/202612050030-commission-ledger-validator.js') as typeof holdMigration;
const completionValidatorMigration =
  require('../migrations/202612050031-order-completion-validator.js') as typeof holdMigration;
const holdSettlementValidatorMigration =
  require('../migrations/202612050032-order-hold-settlement-validator.js') as typeof holdMigration;
const rejectionMigration =
  require('../migrations/202612080033-order-rejection.js') as typeof holdMigration;

test(
  'catalogue and service forms are audited, versioned, public-safe, and permission guarded in MongoDB',
  {
    skip: testUri ? false : 'Set MONGODB_TEST_URI to a test-only MongoDB replica set.',
  },
  async (t) => {
    if (!testUri) throw new Error('MONGODB_TEST_URI is required.');
    const parsedUri = new URL(testUri);
    assert.match(parsedUri.pathname, /(?:^|_)test(?:_|$)/i);
    const databaseName = `crm_test_catalogue_${randomUUID().replaceAll('-', '')}`;
    parsedUri.pathname = `/${databaseName}`;
    process.env.MONGODB_IMMUTABLE_DATABASE = `${databaseName}_immutable`;

    const [
      { AdminCatalogueController, CatalogueController },
      { CatalogueRepository },
      { CatalogueService },
      { AuditService },
      { PermissionGuard },
      { SessionService },
      { PartnersRepository },
      { AuditModel, RoleModel, UserModel },
      { CatalogueServiceModel, ServiceCategoryModel, ServiceFormModel, ServicePricingModel },
      { OrderModel, OrderEventModel },
      { OrderStatusLinkModel },
      { PartnerModel, PartnerUserModel },
    ] = await Promise.all([
      import('../src/modules/catalogue/catalogue.controller'),
      import('../src/modules/catalogue/catalogue.repository'),
      import('../src/modules/catalogue/catalogue.service'),
      import('../src/modules/identity/audit.service'),
      import('../src/modules/identity/permission.guard'),
      import('../src/modules/identity/session.service'),
      import('../src/modules/partners/partners.repository'),
      import('../src/modules/identity/models'),
      import('../src/modules/catalogue/models'),
      import('../src/modules/orders/models'),
      import('../src/modules/orders/status-link.models'),
      import('../src/modules/partners/models'),
    ]);
    const sessions = new Map<string, { userId: string; kind: 'admin' | 'partner' }>();
    let app: Awaited<ReturnType<typeof NestFactory.create>> | undefined;
    const previousEnvironment = process.env.NODE_ENV;
    try {
      await mongoose.connect(parsedUri.toString());
      assert.equal(mongoose.connection.name, databaseName);
      process.env.NODE_ENV = 'test';
      const db = mongoose.connection.db;
      if (!db) throw new Error('Test MongoDB connection has no database handle.');
      await migration.up(db);
      await pricingMigration.up(db);
      await orderMigration.up(db);
      await cancellationMigration.up(db);
      await statusLinkMigration.up(db);
      await holdMigration.up(db);
      await assignmentMigration.up(db);
      await (require('../migrations/202612040030-order-start.js') as typeof holdMigration).up(db);
      await queryMigration.up(db);
      await resumeMigration.up(db);
      await completionMigration.up(db);
      await commissionValidatorMigration.up(db);
      await completionValidatorMigration.up(db);
      await holdSettlementValidatorMigration.up(db);
      await rejectionMigration.up(db);
      await Promise.all([
        AuditModel.init(),
        RoleModel.init(),
        UserModel.init(),
        CatalogueServiceModel.init(),
        ServiceCategoryModel.init(),
        ServiceFormModel.init(),
        ServicePricingModel.init(),
        OrderModel.init(),
        OrderEventModel.init(),
        OrderStatusLinkModel.init(),
        PartnerModel.init(),
        PartnerUserModel.init(),
      ]);
      const managerRole = await RoleModel.create({
        key: `catalogue-manager-${randomUUID()}`,
        name: 'Catalogue manager',
        kind: 'admin',
        permissions: ['services.read', 'services.manage', 'orders.read'],
        system: false,
      });
      const readerRole = await RoleModel.create({
        key: `catalogue-reader-${randomUUID()}`,
        name: 'Catalogue reader',
        kind: 'admin',
        permissions: ['services.read'],
        system: false,
      });
      const partnerRole = await RoleModel.create({
        key: `catalogue-partner-${randomUUID()}`,
        name: 'Partner service reader',
        kind: 'partner',
        permissions: ['services.read', 'orders.create', 'orders.read'],
        system: false,
      });
      const partnerReadOnlyRole = await RoleModel.create({
        key: `catalogue-partner-reader-${randomUUID()}`,
        name: 'Partner order reader',
        kind: 'partner',
        permissions: ['services.read', 'orders.read'],
        system: false,
      });
      const partnerServicesOnlyRole = await RoleModel.create({
        key: `catalogue-partner-services-only-${randomUUID()}`,
        name: 'Partner without order access',
        kind: 'partner',
        permissions: ['services.read'],
        system: false,
      });
      const pricingRole = await RoleModel.create({
        key: `catalogue-pricing-approver-${randomUUID()}`,
        name: 'Catalogue pricing approver',
        kind: 'admin',
        permissions: ['services.read', 'services.manage', 'settings.manage'],
        system: false,
      });
      const manager = await UserModel.create({
        email: `manager-${randomUUID()}@example.test`,
        name: 'Catalogue Manager',
        passwordHash: 'unused',
        kind: 'admin',
        status: 'active',
        roleIds: [managerRole._id],
        totpEnabled: true,
        failedLogins: 0,
      });
      const reader = await UserModel.create({
        email: `reader-${randomUUID()}@example.test`,
        name: 'Catalogue Reader',
        passwordHash: 'unused',
        kind: 'admin',
        status: 'active',
        roleIds: [readerRole._id],
        totpEnabled: true,
        failedLogins: 0,
      });
      const partnerUser = await UserModel.create({
        email: `partner-${randomUUID()}@example.test`,
        name: 'Partner User',
        passwordHash: 'unused',
        kind: 'partner',
        status: 'active',
        roleIds: [partnerRole._id],
        totpEnabled: true,
        failedLogins: 0,
      });
      const pricingApprover = await UserModel.create({
        email: `pricing-approver-${randomUUID()}@example.test`,
        name: 'Pricing Approver',
        passwordHash: 'unused',
        kind: 'admin',
        status: 'active',
        roleIds: [pricingRole._id],
        totpEnabled: true,
        failedLogins: 0,
      });
      const partner = await PartnerModel.create({
        code: `CAT-${randomUUID().slice(0, 8)}`,
        path: [],
        tier: 'retailer',
        status: 'active',
        applicationId: new mongoose.Types.ObjectId(),
        ownerUserId: partnerUser._id,
        businessName: 'Catalogue Test Partner',
        legalType: 'LLP',
        mobile: '9876543210',
        email: partnerUser.email,
        city: 'Pune',
        state: 'Maharashtra',
        pin: '411001',
      });
      partner.path = [partner._id];
      await partner.save();
      const secondPartnerUser = await UserModel.create({
        email: `partner-two-${randomUUID()}@example.test`,
        name: 'Second Partner User',
        passwordHash: 'unused',
        kind: 'partner',
        status: 'active',
        roleIds: [partnerRole._id],
        totpEnabled: true,
        failedLogins: 0,
      });
      const partnerReadOnlyUser = await UserModel.create({
        email: `partner-reader-${randomUUID()}@example.test`,
        name: 'Partner Read Only User',
        passwordHash: 'unused',
        kind: 'partner',
        status: 'active',
        roleIds: [partnerReadOnlyRole._id],
        totpEnabled: true,
        failedLogins: 0,
      });
      const partnerServicesOnlyUser = await UserModel.create({
        email: `partner-services-only-${randomUUID()}@example.test`,
        name: 'Partner Services Only User',
        passwordHash: 'unused',
        kind: 'partner',
        status: 'active',
        roleIds: [partnerServicesOnlyRole._id],
        totpEnabled: true,
        failedLogins: 0,
      });
      const secondPartner = await PartnerModel.create({
        code: `CAT-${randomUUID().slice(0, 8)}`,
        path: [],
        tier: 'retailer',
        status: 'active',
        applicationId: new mongoose.Types.ObjectId(),
        ownerUserId: secondPartnerUser._id,
        businessName: 'Second Catalogue Test Partner',
        legalType: 'LLP',
        mobile: '9876543211',
        email: secondPartnerUser.email,
        city: 'Pune',
        state: 'Maharashtra',
        pin: '411002',
      });
      secondPartner.path = [secondPartner._id];
      await secondPartner.save();
      await PartnerUserModel.create({
        partnerId: partner._id,
        userId: partnerUser._id,
        role: 'owner',
        staffPermissions: [],
        status: 'active',
      });
      await PartnerUserModel.create({
        partnerId: secondPartner._id,
        userId: secondPartnerUser._id,
        role: 'owner',
        staffPermissions: [],
        status: 'active',
      });
      await PartnerUserModel.create({
        partnerId: secondPartner._id,
        userId: partnerReadOnlyUser._id,
        role: 'staff',
        staffPermissions: [],
        status: 'active',
      });
      await PartnerUserModel.create({
        partnerId: secondPartner._id,
        userId: partnerServicesOnlyUser._id,
        role: 'staff',
        staffPermissions: [],
        status: 'active',
      });
      sessions.set('catalogue-manager', { userId: String(manager._id), kind: 'admin' });
      sessions.set('catalogue-reader', { userId: String(reader._id), kind: 'admin' });
      sessions.set('catalogue-partner', { userId: String(partnerUser._id), kind: 'partner' });
      sessions.set('catalogue-partner-two', {
        userId: String(secondPartnerUser._id),
        kind: 'partner',
      });
      sessions.set('catalogue-partner-reader', {
        userId: String(partnerReadOnlyUser._id),
        kind: 'partner',
      });
      sessions.set('catalogue-partner-services-only', {
        userId: String(partnerServicesOnlyUser._id),
        kind: 'partner',
      });
      sessions.set('catalogue-pricing-approver', {
        userId: String(pricingApprover._id),
        kind: 'admin',
      });

      const { WalletRepository } = await import('../src/modules/wallet/wallet.repository');
      const { LedgerRepository } = await import('../src/modules/wallet/ledger.repository');
      const { WalletReconciliationRepository } =
        await import('../src/modules/wallet/wallet-reconciliation.repository');
      const { CommissionEngineRepository } =
        await import('../src/modules/commissions/commission-engine.repository');
      const { CommissionEngineService } =
        await import('../src/modules/commissions/commission-engine.service');
      const { ORDER_COMPLETION_COMMISSION } =
        await import('../src/modules/orders/completion-commission');
      class CatalogueTestModule {}
      const [
        { OrdersController },
        { AdminOrdersController },
        { PublicOrdersController },
        { OrdersRepository },
        { OrdersService },
      ] = await Promise.all([
        import('../src/modules/orders/orders.controller'),
        import('../src/modules/orders/admin-orders.controller'),
        import('../src/modules/orders/public-orders.controller'),
        import('../src/modules/orders/orders.repository'),
        import('../src/modules/orders/orders.service'),
      ]);
      Module({
        controllers: [
          CatalogueController,
          AdminCatalogueController,
          OrdersController,
          AdminOrdersController,
          PublicOrdersController,
        ],
        providers: [
          CatalogueRepository,
          CatalogueService,
          OrdersRepository,
          OrdersService,
          WalletRepository,
          LedgerRepository,
          WalletReconciliationRepository,
          (await import('../src/modules/billing/invoice.repository')).InvoiceRepository,
          AuditService,
          PermissionGuard,
          PartnersRepository,
          CommissionEngineRepository,
          {
            provide: CommissionEngineService,
            useFactory: (
              rules: CommissionEngineRepositoryType,
              wallets: WalletRepositoryType,
              ledger: LedgerRepositoryType,
              partners: PartnersRepositoryType,
            ) => new CommissionEngineService(rules, wallets, ledger, partners),
            inject: [
              CommissionEngineRepository,
              WalletRepository,
              LedgerRepository,
              PartnersRepository,
            ],
          },
          { provide: ORDER_COMPLETION_COMMISSION, useExisting: CommissionEngineService },
          Reflector,
          { provide: APP_GUARD, useExisting: PermissionGuard },
          {
            provide: SessionService,
            useValue: {
              getRequestSession: async (req: Request) => {
                const value = sessions.get(req.header('x-test-session') ?? '');
                return value ? { value: { ...value, stage: 'authenticated' } } : null;
              },
              assertCsrf: async () => undefined,
            },
          },
        ],
      })(CatalogueTestModule);
      app = await NestFactory.create(CatalogueTestModule, { logger: false });
      app.use((req: Request, _res: Response, next: NextFunction) => {
        Object.defineProperty(req, 'ip', { value: '198.51.100.18', configurable: true });
        next();
      });
      app.setGlobalPrefix('api');
      await app.init();
      const http = app.getHttpServer();
      await request(http).get('/api/v1/admin/services').expect(401);
      await request(http)
        .get('/api/v1/admin/services')
        .set('x-test-session', 'catalogue-reader')
        .expect(403);

      const created = await request(http)
        .post('/api/v1/admin/services')
        .set('x-test-session', 'catalogue-manager')
        .send({
          key: 'tax_filing',
          name: 'SYNTHETIC-Tax filing support',
          category: 'SYNTHETIC-Tax and compliance',
          description: 'Prepare a filing packet.',
          basePricePaise: 125000,
          costPaise: 80000,
          gstRateBps: 1800,
          requiredDocuments: ['PAN'],
          turnaroundHours: 48,
          active: true,
        })
        .expect(201);
      const serviceId = created.body.service._id as string;
      assert.equal(created.body.service.basePricePaise, 125000);
      await t.test(
        'service prices and published forms remain hidden until approved settings exist',
        async () => {
          const publicBeforeApproval = await request(http).get('/api/v1/services').expect(200);
          assert.equal(
            publicBeforeApproval.body.items.some(
              (service: { _id: string }) => service._id === serviceId,
            ),
            false,
          );
          await request(http)
            .get(`/api/v1/admin/services/${serviceId}/pricing`)
            .set('x-test-session', 'catalogue-manager')
            .expect(200)
            .expect(({ body }) => {
              assert.equal(body.pricingApproved, false);
              assert.equal(body.approvedBy, null);
            });
          await request(http)
            .put(`/api/v1/admin/services/${serviceId}/pricing`)
            .set('x-test-session', 'catalogue-manager')
            .send({
              pricePaise: 125000,
              gstRateBps: 1800,
              taxTreatmentCode: 'SYNTHETIC_STANDARD',
              effectiveFrom: '2026-01-01T00:00:00.000Z',
            })
            .expect(200)
            .expect(({ body }) => assert.equal(body.pricingApproved, false));
          await request(http)
            .put(`/api/v1/admin/forms/${serviceId}`)
            .set('x-test-session', 'catalogue-manager')
            .send({
              expectedVersion: 0,
              fields: [
                { key: 'customer_name', label: 'Customer name', type: 'text', required: true },
              ],
            })
            .expect(200);
          await request(http)
            .get(`/api/v1/services/${serviceId}/form`)
            .set('x-test-session', 'catalogue-partner')
            .expect(404);
          const unapprovedOrderCount = await OrderModel.countDocuments({});
          const blockedOrder = await request(http)
            .post('/api/v1/partner/orders/drafts')
            .set('x-test-session', 'catalogue-partner')
            .send({
              idempotencyKey: `unapproved-${randomUUID()}`,
              serviceId,
              formVersion: 1,
              customer: { name: 'SYNTHETIC-Customer', mobile: '9876543212' },
              answers: { customer_name: 'SYNTHETIC-Customer' },
            })
            .expect(409);
          assert.equal(blockedOrder.body.code, 'SERVICE_NOT_ORDERABLE');
          assert.equal(await OrderModel.countDocuments({}), unapprovedOrderCount);
          await request(http)
            .post(`/api/v1/admin/services/${serviceId}/forms/1/approve`)
            .set('x-test-session', 'catalogue-pricing-approver')
            .expect(409);
          await request(http)
            .post(`/api/v1/admin/services/${serviceId}/pricing/approve`)
            .set('x-test-session', 'catalogue-manager')
            .expect(403);
          await request(http)
            .post(`/api/v1/admin/services/${serviceId}/pricing/approve`)
            .set('x-test-session', 'catalogue-pricing-approver')
            .expect(200)
            .expect(({ body }) => {
              assert.equal(body.pricingApproved, true);
              assert.ok(body.approvedBy);
              assert.ok(body.approvedAt);
            });
          const publicAfterApproval = await request(http).get('/api/v1/services').expect(200);
          const visible = publicAfterApproval.body.items.find(
            (service: { _id: string }) => service._id === serviceId,
          );
          assert.ok(visible);
          assert.equal(visible.basePricePaise, 125000);
          assert.equal('costPaise' in visible, false);
          assert.ok(
            await AuditModel.exists({
              action: 'catalogue.service_pricing_approved',
              entityId: serviceId,
            }),
          );
          await request(http)
            .get(`/api/v1/services/${serviceId}/form`)
            .set('x-test-session', 'catalogue-partner')
            .expect(404);
        },
      );
      const invalid = await request(http)
        .post('/api/v1/admin/services')
        .set('x-test-session', 'catalogue-manager')
        .send({
          key: 'fractional',
          name: 'Fractional test',
          category: 'Tax and compliance',
          basePricePaise: 1.5,
          gstRateBps: 1800,
        })
        .expect(400);
      assert.ok(invalid.body.message);

      await request(http)
        .get(`/api/v1/admin/forms/${serviceId}`)
        .set('x-test-session', 'catalogue-manager')
        .expect(200)
        .expect(({ body }) => assert.equal(body.form.version, 1));
      await request(http)
        .post(`/api/v1/admin/services/${serviceId}/forms/1/approve`)
        .set('x-test-session', 'catalogue-pricing-approver')
        .expect(200)
        .expect(({ body }) => {
          assert.equal(body.approvedFormVersion, 1);
          assert.ok(body.formApprovedAt);
        });
      await request(http)
        .put(`/api/v1/admin/forms/${serviceId}`)
        .set('x-test-session', 'catalogue-manager')
        .send({
          expectedVersion: 0,
          fields: [{ key: 'business_name', label: 'Business name', type: 'text', required: true }],
        })
        .expect(409);
      await request(http)
        .get(`/api/v1/admin/forms/${serviceId}`)
        .set('x-test-session', 'catalogue-manager')
        .expect(200)
        .expect(({ body }) => assert.equal(body.form.version, 1));
      await request(http)
        .get(`/api/v1/services/${serviceId}/form`)
        .set('x-test-session', 'catalogue-partner')
        .expect(200)
        .expect(({ body }) => assert.equal(body.serviceId, serviceId));
      await t.test(
        'partner draft orders snapshot the approved form and scope idempotent reads',
        async () => {
          const draftBody = {
            idempotencyKey: `catalogue-order-${randomUUID()}`,
            serviceId,
            formVersion: 1,
            customer: {
              name: 'SYNTHETIC-Customer',
              email: 'customer@example.test',
              mobile: '9876543212',
            },
            answers: { customer_name: 'SYNTHETIC-Customer' },
          };
          const createdDraft = await request(http)
            .post('/api/v1/partner/orders/drafts')
            .set('x-test-session', 'catalogue-partner')
            .send(draftBody)
            .expect(201);
          assert.equal(createdDraft.body.status, 'draft');
          assert.equal(createdDraft.body.totalPaise, null);
          assert.equal(createdDraft.body.formSnapshot.version, 1);
          assert.equal(await OrderEventModel.countDocuments({ orderId: createdDraft.body.id }), 1);
          const replay = await request(http)
            .post('/api/v1/partner/orders/drafts')
            .set('x-test-session', 'catalogue-partner')
            .send(draftBody)
            .expect(200);
          assert.equal(replay.body.id, createdDraft.body.id);
          assert.equal(await OrderEventModel.countDocuments({ orderId: createdDraft.body.id }), 1);
          const concurrentBody = { ...draftBody, idempotencyKey: `parallel-${randomUUID()}` };
          const [parallelFirst, parallelSecond] = await Promise.all([
            request(http)
              .post('/api/v1/partner/orders/drafts')
              .set('x-test-session', 'catalogue-partner')
              .send(concurrentBody),
            request(http)
              .post('/api/v1/partner/orders/drafts')
              .set('x-test-session', 'catalogue-partner')
              .send(concurrentBody),
          ]);
          assert.ok([200, 201].includes(parallelFirst.status));
          assert.ok([200, 201].includes(parallelSecond.status));
          assert.equal(parallelFirst.body.id, parallelSecond.body.id);
          assert.equal(await OrderEventModel.countDocuments({ orderId: parallelFirst.body.id }), 1);
          const mismatchedReplay = await request(http)
            .post('/api/v1/partner/orders/drafts')
            .set('x-test-session', 'catalogue-partner')
            .send({ ...draftBody, answers: { customer_name: 'Different' } })
            .expect(409);
          assert.equal(mismatchedReplay.body.code, 'IDEMPOTENCY_KEY_REUSED');
          await request(http)
            .get('/api/v1/partner/orders')
            .set('x-test-session', 'catalogue-partner')
            .expect(200)
            .expect(({ body }) => {
              assert.ok(
                body.items.some((item: { id: string }) => item.id === createdDraft.body.id),
              );
            });
          await request(http)
            .get('/api/v1/partner/orders')
            .set('x-test-session', 'catalogue-partner-two')
            .expect(200)
            .expect(({ body }) => {
              assert.equal(
                body.items.some((item: { id: string }) => item.id === createdDraft.body.id),
                false,
              );
            });
          await request(http)
            .post('/api/v1/partner/orders/drafts')
            .set('x-test-session', 'catalogue-manager')
            .send(draftBody)
            .expect(403);
          await request(http)
            .post('/api/v1/partner/orders/drafts')
            .set('x-test-session', 'catalogue-partner')
            .send({ ...draftBody, idempotencyKey: `invalid-${randomUUID()}`, answers: {} })
            .expect(400);
          const countBeforeUnknownAnswer = await OrderModel.countDocuments({});
          await request(http)
            .post('/api/v1/partner/orders/drafts')
            .set('x-test-session', 'catalogue-partner')
            .send({
              ...draftBody,
              idempotencyKey: `unknown-${randomUUID()}`,
              answers: {
                customer_name: 'SYNTHETIC-Customer',
                private_note: 'not in approved form',
              },
            })
            .expect(400);
          assert.equal(await OrderModel.countDocuments({}), countBeforeUnknownAnswer);
          const rollbackKey = `rollback-${randomUUID()}`;
          const rollbackBody = { ...draftBody, idempotencyKey: rollbackKey };
          const eventsBeforeRollback = await OrderEventModel.countDocuments({});
          const originalEventCreate = OrderEventModel.create;
          try {
            OrderEventModel.create = (async () => {
              throw new Error('Synthetic order event insert failure.');
            }) as typeof OrderEventModel.create;
            await request(http)
              .post('/api/v1/partner/orders/drafts')
              .set('x-test-session', 'catalogue-partner')
              .send(rollbackBody)
              .expect(500);
          } finally {
            OrderEventModel.create = originalEventCreate;
          }
          assert.equal(await OrderModel.countDocuments({ idempotencyKey: rollbackKey }), 0);
          assert.equal(await OrderEventModel.countDocuments({}), eventsBeforeRollback);
          const rollbackRetry = await request(http)
            .post('/api/v1/partner/orders/drafts')
            .set('x-test-session', 'catalogue-partner')
            .send(rollbackBody)
            .expect(201);
          assert.equal(await OrderModel.countDocuments({ idempotencyKey: rollbackKey }), 1);
          assert.equal(await OrderEventModel.countDocuments({ orderId: rollbackRetry.body.id }), 1);
          await request(http)
            .get('/api/v1/partner/orders')
            .set('x-test-session', 'catalogue-manager')
            .expect(403);
        },
      );
      await t.test(
        'partners may cancel only scoped drafts with an immutable reason event',
        async () => {
          const cancelKey = `cancel-${randomUUID()}`;
          const cancelBody = {
            idempotencyKey: cancelKey,
            serviceId,
            formVersion: 1,
            customer: { name: 'SYNTHETIC-Cancellation customer' },
            answers: { customer_name: 'SYNTHETIC-Cancellation customer' },
          };
          const createdOrder = await request(http)
            .post('/api/v1/partner/orders/drafts')
            .set('x-test-session', 'catalogue-partner')
            .send(cancelBody)
            .expect(201);
          const orderId = createdOrder.body.id as string;
          const eventCountBefore = await OrderEventModel.countDocuments({ orderId });
          const walletCountBefore = await db.collection('wallets').countDocuments({});
          const ledgerDb = db.client.db(`${databaseName}_immutable`);
          const ledgerCountBefore = await ledgerDb.collection('ledger_entries').countDocuments({});

          await request(http)
            .post(`/api/v1/partner/orders/drafts/${orderId}/cancel`)
            .send({ reason: 'Customer withdrew request' })
            .expect(401);
          await request(http)
            .post(`/api/v1/partner/orders/drafts/${orderId}/cancel`)
            .set('x-test-session', 'catalogue-partner-reader')
            .send({ reason: 'Customer withdrew request' })
            .expect(403);
          await request(http)
            .post(`/api/v1/partner/orders/drafts/${orderId}/cancel`)
            .set('x-test-session', 'catalogue-partner-two')
            .send({ reason: 'Customer withdrew request' })
            .expect(404);
          await request(http)
            .post(`/api/v1/partner/orders/drafts/${orderId}/cancel`)
            .set('x-test-session', 'catalogue-partner')
            .send({ reason: '  ' })
            .expect(400);
          await request(http)
            .post(`/api/v1/partner/orders/drafts/${'f'.repeat(24)}/cancel`)
            .set('x-test-session', 'catalogue-partner')
            .send({ reason: 'Customer withdrew request' })
            .expect(404);

          const originalEventCreate = OrderEventModel.create;
          try {
            OrderEventModel.create = (async () => {
              throw new Error('Synthetic cancellation event insert failure.');
            }) as typeof OrderEventModel.create;
            await request(http)
              .post(`/api/v1/partner/orders/drafts/${orderId}/cancel`)
              .set('x-test-session', 'catalogue-partner')
              .send({ reason: 'Customer withdrew request' })
              .expect(500);
          } finally {
            OrderEventModel.create = originalEventCreate;
          }
          assert.equal(
            await OrderModel.findById(orderId)
              .lean()
              .then((order) => order?.status),
            'draft',
          );
          assert.equal(await OrderEventModel.countDocuments({ orderId }), eventCountBefore);

          const concurrent = await Promise.all([
            request(http)
              .post(`/api/v1/partner/orders/drafts/${orderId}/cancel`)
              .set('x-test-session', 'catalogue-partner')
              .send({ reason: 'Customer withdrew request' }),
            request(http)
              .post(`/api/v1/partner/orders/drafts/${orderId}/cancel`)
              .set('x-test-session', 'catalogue-partner')
              .send({ reason: 'Customer withdrew request' }),
          ]);
          for (const response of concurrent) {
            assert.equal(response.status, 200);
            assert.equal(response.body.status, 'cancelled');
          }
          const cancelled = concurrent[0]!.body;
          assert.equal(cancelled.totalPaise, null);
          const listPath = '/api/v1/partner/orders';
          await request(http).get(listPath).query({ status: 'cancelled' }).expect(401);
          await request(http)
            .get(listPath)
            .query({ status: 'cancelled' })
            .set('x-test-session', 'catalogue-partner-services-only')
            .expect(403);
          for (const status of ['completed', ['draft', 'cancelled']]) {
            await request(http)
              .get(listPath)
              .query({ status })
              .set('x-test-session', 'catalogue-partner')
              .expect(400);
          }
          await request(http)
            .get(listPath)
            .query({ status: 'cancelled', page: 1, pageSize: 1 })
            .set('x-test-session', 'catalogue-partner')
            .expect(200)
            .expect(({ body }) => {
              assert.equal(body.total, 1);
              assert.deepEqual(
                body.items.map((item: { id: string }) => item.id),
                [orderId],
              );
            });
          await request(http)
            .get(listPath)
            .query({ status: 'cancelled', page: 2, pageSize: 1 })
            .set('x-test-session', 'catalogue-partner')
            .expect(200)
            .expect(({ body }) => {
              assert.equal(body.total, 1);
              assert.deepEqual(body.items, []);
            });
          await request(http)
            .get(listPath)
            .query({ status: 'cancelled' })
            .set('x-test-session', 'catalogue-partner-two')
            .expect(200)
            .expect(({ body }) => {
              assert.equal(body.total, 0);
              assert.deepEqual(body.items, []);
            });
          assert.equal(
            await OrderModel.countDocuments({ _id: new mongoose.Types.ObjectId(orderId) }),
            1,
          );
          assert.equal(await OrderEventModel.countDocuments({ orderId }), eventCountBefore + 1);
          const cancelEvent = await OrderEventModel.findOne({
            orderId: new mongoose.Types.ObjectId(orderId),
            event: 'draft_cancelled',
          }).lean();
          assert.equal(cancelEvent?.reason, 'Customer withdrew request');
          assert.equal(String(cancelEvent?.actorUserId), String(partnerUser._id));
          assert.ok(cancelEvent?.createdAt instanceof Date);

          const repeated = await request(http)
            .post(`/api/v1/partner/orders/drafts/${orderId}/cancel`)
            .set('x-test-session', 'catalogue-partner')
            .send({ reason: 'A retry must not add a second event' })
            .expect(200);
          assert.equal(repeated.body.status, 'cancelled');
          assert.equal(await OrderEventModel.countDocuments({ orderId }), eventCountBefore + 1);
          assert.equal(await db.collection('wallets').countDocuments({}), walletCountBefore);
          assert.equal(
            await ledgerDb.collection('ledger_entries').countDocuments({}),
            ledgerCountBefore,
          );
          await request(http)
            .get('/api/v1/partner/orders')
            .set('x-test-session', 'catalogue-partner')
            .expect(200)
            .expect(({ body }) => {
              assert.equal(
                body.items.find((item: { id: string }) => item.id === orderId)?.status,
                'cancelled',
              );
            });
        },
      );
      await t.test(
        'partner order details return scoped snapshots and ordered safe events',
        async () => {
          const detailOrder = await request(http)
            .post('/api/v1/partner/orders/drafts')
            .set('x-test-session', 'catalogue-partner')
            .send({
              idempotencyKey: `detail-${randomUUID()}`,
              serviceId,
              formVersion: 1,
              customer: {
                name: 'SYNTHETIC-Order detail customer',
                email: 'detail@example.test',
              },
              answers: { customer_name: 'SYNTHETIC-Order detail customer' },
            })
            .expect(201);
          const orderId = detailOrder.body.id as string;
          await request(http)
            .post(`/api/v1/partner/orders/drafts/${orderId}/cancel`)
            .set('x-test-session', 'catalogue-partner')
            .send({ reason: 'SYNTHETIC-Order detail cancellation reason' })
            .expect(200);

          const detailUrl = `/api/v1/partner/orders/${orderId}`;
          await request(http).get(detailUrl).expect(401);
          await request(http)
            .get(detailUrl)
            .set('x-test-session', 'catalogue-partner-services-only')
            .expect(403);
          await request(http)
            .get(`/api/v1/partner/orders/${'f'.repeat(24)}`)
            .set('x-test-session', 'catalogue-partner')
            .expect(404);
          await request(http)
            .get(detailUrl)
            .set('x-test-session', 'catalogue-partner-two')
            .expect(404);

          const detailResponse = await request(http)
            .get(detailUrl)
            .set('x-test-session', 'catalogue-partner');
          assert.equal(detailResponse.status, 200, JSON.stringify(detailResponse.body));
          {
            const { body } = detailResponse;
            assert.equal(body.order.id, orderId);
            assert.equal(body.order.status, 'cancelled');
            assert.equal(body.order.customer.name, 'SYNTHETIC-Order detail customer');
            assert.equal(body.order.customer.email, 'detail@example.test');
            assert.equal(body.order.serviceSnapshot.key, 'tax_filing');
            assert.equal(body.order.formSnapshot.version, 1);
            assert.equal(body.order.totalPaise, null);
            assert.ok(Date.parse(body.order.createdAt));
            assert.deepEqual(
              body.events.map((event: { event: string }) => event.event),
              ['draft_created', 'draft_cancelled'],
            );
            assert.equal(body.events[1].reason, 'SYNTHETIC-Order detail cancellation reason');
            assert.ok(Date.parse(body.events[0].createdAt) <= Date.parse(body.events[1].createdAt));
            assert.equal(JSON.stringify(body).includes('idempotencyKey'), false);
            assert.equal(JSON.stringify(body).includes('requestHash'), false);
            assert.equal(JSON.stringify(body).includes('actorUserId'), false);
          }
        },
      );
      await t.test(
        'partner status links are private capabilities with rotation, expiry, and a redacted public view',
        async () => {
          const draft = await request(http)
            .post('/api/v1/partner/orders/drafts')
            .set('x-test-session', 'catalogue-partner')
            .send({
              idempotencyKey: `status-link-${randomUUID()}`,
              serviceId,
              formVersion: 1,
              customer: {
                name: 'SYNTHETIC-Private status customer',
                email: 'private-status@example.test',
                mobile: '9876543210',
              },
              answers: { customer_name: 'SYNTHETIC-Private status customer' },
            })
            .expect(201);
          const orderId = draft.body.id as string;
          const draftRecord = await OrderModel.findById(orderId).lean();
          assert.ok(draftRecord);

          await request(http).post(`/api/v1/partner/orders/${orderId}/status-link`).expect(401);
          await request(http)
            .post(`/api/v1/partner/orders/${orderId}/status-link`)
            .set('x-test-session', 'catalogue-partner-services-only')
            .expect(403);
          await request(http)
            .post(`/api/v1/partner/orders/${orderId}/status-link`)
            .set('x-test-session', 'catalogue-partner-two')
            .expect(404);

          const linksBeforeFailedIssue = await OrderStatusLinkModel.countDocuments({ orderId });
          const eventsBeforeFailedIssue = await OrderEventModel.countDocuments({
            orderId,
            event: 'status_link_issued',
          });
          const originalStatusEventCreate = OrderEventModel.create;
          try {
            OrderEventModel.create = (async () => {
              throw new Error('Synthetic status-link event insert failure.');
            }) as typeof OrderEventModel.create;
            await request(http)
              .post(`/api/v1/partner/orders/${orderId}/status-link`)
              .set('x-test-session', 'catalogue-partner')
              .expect(500);
          } finally {
            OrderEventModel.create = originalStatusEventCreate;
          }
          assert.equal(
            await OrderStatusLinkModel.countDocuments({ orderId }),
            linksBeforeFailedIssue,
          );
          assert.equal(
            await OrderEventModel.countDocuments({ orderId, event: 'status_link_issued' }),
            eventsBeforeFailedIssue,
          );

          const issued = await request(http)
            .post(`/api/v1/partner/orders/${orderId}/status-link`)
            .set('x-test-session', 'catalogue-partner')
            .expect(201);
          assert.match(issued.body.token, /^[A-Za-z0-9_-]{43}$/);
          assert.ok(
            Math.abs(Date.parse(issued.body.expiresAt) - Date.now() - 30 * 24 * 60 * 60 * 1000) <
              5000,
          );
          const issuedHash = createHash('sha256').update(issued.body.token).digest('hex');
          const issuedRecord = await OrderStatusLinkModel.findOne({ tokenHash: issuedHash }).lean();
          assert.ok(issuedRecord);
          assert.equal(JSON.stringify(issuedRecord).includes(issued.body.token), false);
          assert.equal(issuedRecord.orderId.toString(), orderId);
          assert.equal(issuedRecord.partnerId.toString(), String(partner._id));

          await request(http)
            .get(`/api/v1/public/orders/status?token=${encodeURIComponent(issued.body.token)}`)
            .expect(404);
          const firstPublic = await request(http)
            .post('/api/v1/public/orders/status')
            .send({ token: issued.body.token })
            .expect(200);
          assert.equal(firstPublic.headers['cache-control'], 'no-store');
          assert.deepEqual(Object.keys(firstPublic.body).sort(), [
            'events',
            'orderNumber',
            'serviceName',
            'status',
            'updatedAt',
          ]);
          assert.equal(firstPublic.body.orderNumber, orderId.slice(-8).toUpperCase());
          assert.equal(firstPublic.body.status, 'draft');
          assert.equal(firstPublic.body.serviceName, 'SYNTHETIC-Tax filing support');
          assert.equal(JSON.stringify(firstPublic.body).includes('Private status customer'), false);
          assert.equal(
            JSON.stringify(firstPublic.body).includes('private-status@example.test'),
            false,
          );
          assert.equal(JSON.stringify(firstPublic.body).includes('9876543210'), false);
          assert.equal(JSON.stringify(firstPublic.body).includes('customer_name'), false);
          assert.equal(JSON.stringify(firstPublic.body).includes('partnerId'), false);
          assert.equal(JSON.stringify(firstPublic.body).includes('Paise'), false);
          await OrderStatusLinkModel.updateOne(
            { tokenHash: issuedHash },
            { $set: { expiresAt: new Date(Date.now() - 1000) } },
          );
          await request(http)
            .post('/api/v1/public/orders/status')
            .send({ token: issued.body.token })
            .expect(404);

          const rotated = await request(http)
            .post(`/api/v1/partner/orders/${orderId}/status-link`)
            .set('x-test-session', 'catalogue-partner')
            .expect(201);
          assert.notEqual(rotated.body.token, issued.body.token);
          const oldRecord = await OrderStatusLinkModel.findOne({ tokenHash: issuedHash }).lean();
          assert.ok(oldRecord?.revokedAt instanceof Date);
          await request(http)
            .post('/api/v1/public/orders/status')
            .send({ token: issued.body.token })
            .expect(404);
          await request(http)
            .post('/api/v1/public/orders/status')
            .send({ token: rotated.body.token })
            .expect(200);
          const revokePath = `/api/v1/partner/orders/${orderId}/status-link/revoke`;
          await request(http).post(revokePath).expect(401);
          await request(http)
            .post(revokePath)
            .set('x-test-session', 'catalogue-partner-services-only')
            .expect(403);
          await request(http)
            .post(revokePath)
            .set('x-test-session', 'catalogue-partner-two')
            .expect(404);
          const auditFilter = { action: 'orders.status_link_revoked', entityId: orderId };
          const originalAudit = AuditService.prototype.record;
          try {
            AuditService.prototype.record = async function (req, entry, session) {
              if (entry.action === auditFilter.action) throw new Error('Synthetic audit failure');
              return originalAudit.call(this, req, entry, session);
            };
            await request(http)
              .post(revokePath)
              .set('x-test-session', 'catalogue-partner')
              .expect(500);
          } finally {
            AuditService.prototype.record = originalAudit;
          }
          assert.equal(await AuditModel.countDocuments(auditFilter), 0);
          await request(http)
            .post('/api/v1/public/orders/status')
            .send({ token: rotated.body.token })
            .expect(200);
          await Promise.all(
            Array.from({ length: 2 }, () =>
              request(http)
                .post(revokePath)
                .set('x-test-session', 'catalogue-partner')
                .expect(200, { status: 'revoked' }),
            ),
          );
          const audits = await AuditModel.find(auditFilter).lean();
          assert.equal(audits.length, 1);
          assert.equal(JSON.stringify(audits).includes(rotated.body.token), false);
          const rotatedHash = createHash('sha256').update(rotated.body.token).digest('hex');
          assert.equal(JSON.stringify(audits).includes(rotatedHash), false);
          assert.equal(String(audits[0]?.actorUserId), String(draftRecord.createdBy));
          assert.equal(await OrderStatusLinkModel.countDocuments({ orderId }), 2);
          await request(http)
            .post('/api/v1/public/orders/status')
            .send({ token: rotated.body.token })
            .expect(404);
          await request(http)
            .post('/api/v1/public/orders/status')
            .send({ token: [rotated.body.token] })
            .expect(404);
          assert.equal(
            await OrderModel.findById(orderId)
              .lean()
              .then((o) => o?.status),
            'draft',
          );
          assert.equal(String(draftRecord.partnerId), String(partner._id));
          assert.equal(
            await OrderEventModel.countDocuments({
              orderId: new mongoose.Types.ObjectId(orderId),
              event: 'status_link_issued',
            }),
            2,
          );
        },
      );
      await t.test(
        'admin order queue requires orders.read and returns a bounded safe page',
        async () => {
          const draft = await request(http)
            .post('/api/v1/partner/orders/drafts')
            .set('x-test-session', 'catalogue-partner')
            .send({
              idempotencyKey: `admin-queue-${randomUUID()}`,
              serviceId,
              formVersion: 1,
              customer: { name: 'SYNTHETIC-Admin queue customer' },
              answers: { customer_name: 'SYNTHETIC-Admin queue customer' },
            })
            .expect(201);
          await request(http).get('/api/v1/admin/orders').expect(401);
          await request(http)
            .get('/api/v1/admin/orders')
            .set('x-test-session', 'catalogue-reader')
            .expect(403);
          await request(http)
            .get('/api/v1/admin/orders')
            .set('x-test-session', 'catalogue-partner')
            .expect(403);
          await request(http)
            .get('/api/v1/admin/orders?page=0')
            .set('x-test-session', 'catalogue-manager')
            .expect(400);
          const response = await request(http)
            .get('/api/v1/admin/orders?page=1&pageSize=10')
            .set('x-test-session', 'catalogue-manager');
          assert.equal(response.status, 200, JSON.stringify(response.body));
          assert.equal(response.body.page, 1);
          assert.equal(response.body.pageSize, 10);
          const item = response.body.items.find(
            (order: { _id: string }) => order._id === draft.body.id,
          );
          assert.ok(item);
          assert.equal(item.partnerId, String(partner._id));
          assert.deepEqual(item.partner, {
            code: partner.code,
            businessName: partner.businessName,
          });
          assert.equal(item.status, 'draft');
          assert.equal(item.totalPaise, null);
          assert.equal(item.customerName, 'SYNTHETIC-Admin queue customer');
          assert.equal(JSON.stringify(item).includes('idempotencyKey'), false);
          assert.equal(JSON.stringify(item).includes('requestHash'), false);
          assert.equal(JSON.stringify(item).includes('actorUserId'), false);
          assert.equal(JSON.stringify(item).includes(partner.email), false);

          const firstPage = await request(http)
            .get('/api/v1/admin/orders?page=1&pageSize=1')
            .set('x-test-session', 'catalogue-manager')
            .expect(200);
          const secondPage = await request(http)
            .get('/api/v1/admin/orders?page=2&pageSize=1')
            .set('x-test-session', 'catalogue-manager')
            .expect(200);
          assert.equal(firstPage.body.total, response.body.total);
          assert.equal(secondPage.body.total, response.body.total);
          assert.equal(firstPage.body.items.length, 1);
          assert.equal(secondPage.body.items.length, 1);
          assert.notEqual(firstPage.body.items[0]._id, secondPage.body.items[0]._id);

          await request(http)
            .get(`/api/v1/admin/orders/${draft.body.id}`)
            .set('x-test-session', 'catalogue-reader')
            .expect(403);
          await request(http)
            .get(`/api/v1/admin/orders/${draft.body.id}`)
            .set('x-test-session', 'catalogue-partner')
            .expect(403);
          const detail = await request(http)
            .get(`/api/v1/admin/orders/${draft.body.id}`)
            .set('x-test-session', 'catalogue-manager')
            .expect(200);
          assert.equal(detail.body.order.id, draft.body.id);
          assert.equal(detail.body.order.status, 'draft');
          assert.equal(detail.body.order.customer.name, 'SYNTHETIC-Admin queue customer');
          assert.equal(detail.body.events[0].event, 'draft_created');
          assert.equal(JSON.stringify(detail.body).includes('actorUserId'), false);
        },
      );
      await request(http)
        .get('/api/v1/admin/forms')
        .set('x-test-session', 'catalogue-partner')
        .expect(403);
      assert.ok(await AuditModel.exists({ action: 'service.created', entityId: serviceId }));
      assert.ok(
        await AuditModel.exists({ action: 'service.form_version_created', entityId: serviceId }),
      );

      await t.test(
        'public service catalogue filters, sorts, paginates, and redacts consistently',
        async () => {
          const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
          const category = `M5-04 catalogue ${suffix}`;
          const records = await CatalogueServiceModel.create([
            {
              key: `m504_${suffix}_b`,
              name: 'Sorted service B',
              category,
              description: '',
              basePricePaise: 200,
              costPaise: 100,
              gstRateBps: 0,
              requiredDocuments: [],
              turnaroundHours: null,
              active: true,
            },
            {
              key: `m504_${suffix}_a`,
              name: 'Sorted service A',
              category,
              description: '',
              basePricePaise: 100,
              costPaise: 50,
              gstRateBps: 0,
              requiredDocuments: [],
              turnaroundHours: null,
              active: true,
            },
            {
              key: `m504_${suffix}_inactive`,
              name: 'Inactive service',
              category,
              description: '',
              basePricePaise: 100,
              costPaise: 50,
              gstRateBps: 0,
              requiredDocuments: [],
              turnaroundHours: null,
              active: false,
            },
            {
              key: `m504_${suffix}_unpriced`,
              name: 'Unpriced service',
              category,
              description: '',
              basePricePaise: null,
              costPaise: null,
              gstRateBps: 0,
              requiredDocuments: [],
              turnaroundHours: null,
              active: true,
            },
          ]);
          await ServicePricingModel.create(
            records.slice(0, 2).map((service, index) => ({
              serviceId: service._id,
              revision: 1,
              pricePaise: index === 0 ? 200 : 100,
              gstRateBps: 0,
              taxTreatmentCode: 'SYNTHETIC_TEST',
              effectiveFrom: new Date('2026-01-01T00:00:00.000Z'),
              pricingApproved: true,
              approvedBy: pricingApprover._id,
              approvedAt: new Date(),
              approvedFormVersion: null,
              formApprovedBy: null,
              formApprovedAt: null,
              createdBy: manager._id,
            })),
          );
          const fullPage = await request(http)
            .get('/api/v1/services?page=1&pageSize=100')
            .expect(200);
          const items = fullPage.body.items as Array<{
            _id: string;
            key: string;
            costPaise?: number;
          }>;
          const first = items.findIndex((item) => item.key === `m504_${suffix}_a`);
          const second = items.findIndex((item) => item.key === `m504_${suffix}_b`);
          assert.ok(first >= 0);
          assert.ok(second > first);
          const firstItem = items[first];
          assert.ok(firstItem);
          assert.equal(
            items.some((item) => item.key === `m504_${suffix}_inactive`),
            false,
          );
          assert.equal(
            items.some((item) => item.key === `m504_${suffix}_unpriced`),
            false,
          );
          assert.equal('costPaise' in firstItem, false);

          const firstPageItem = await request(http)
            .get(`/api/v1/services?page=${first + 1}&pageSize=1`)
            .expect(200);
          assert.equal(firstPageItem.body.items.length, 1);
          assert.equal(firstPageItem.body.items[0]._id, String(records[1]?._id));
          assert.equal(firstPageItem.body.total, fullPage.body.total);

          const beyond = await request(http)
            .get('/api/v1/services?page=999&pageSize=100')
            .expect(200);
          assert.deepEqual(beyond.body.items, []);
          assert.equal(beyond.body.total, fullPage.body.total);
          await request(http).get('/api/v1/services?page=1&pageSize=101').expect(400);
        },
      );

      await t.test(
        'category endpoint is public and returns a catalogue page envelope',
        async () => {
          const response = await request(http)
            .get('/api/v1/services/categories?page=1&pageSize=10')
            .expect(200);
          assert.ok(Array.isArray(response.body.items));
          assert.equal(response.body.page, 1);
          assert.equal(response.body.pageSize, 10);
          assert.ok(Number.isSafeInteger(response.body.total));
        },
      );

      await t.test('public category endpoint omits inactive categories', async () => {
        const key = `hidden_${randomUUID().replaceAll('-', '')}`;
        await ServiceCategoryModel.create({
          key,
          name: 'Hidden category',
          active: false,
          sortOrder: 0,
        });
        const response = await request(http).get('/api/v1/services/categories').expect(200);
        assert.equal(
          response.body.items.some((item: { key: string }) => item.key === key),
          false,
        );
      });

      await t.test(
        'public categories use deterministic sort order and key tie-breaks',
        async () => {
          const suffix = randomUUID().replaceAll('-', '').slice(0, 16);
          const firstKey = `ordered_${suffix}_a`;
          const secondKey = `ordered_${suffix}_b`;
          const lastKey = `ordered_${suffix}_c`;
          await ServiceCategoryModel.create([
            { key: lastKey, name: 'Last', active: true, sortOrder: 11 },
            { key: secondKey, name: 'Second', active: true, sortOrder: 10 },
            { key: firstKey, name: 'First', active: true, sortOrder: 10 },
          ]);
          const response = await request(http)
            .get('/api/v1/services/categories?page=1&pageSize=100')
            .expect(200);
          const keys = response.body.items.map((item: { key: string }) => item.key);
          assert.ok(keys.indexOf(firstKey) < keys.indexOf(secondKey));
          assert.ok(keys.indexOf(secondKey) < keys.indexOf(lastKey));
        },
      );

      await t.test(
        'category pagination is bounded, stable, and reports the full total',
        async () => {
          const suffix = randomUUID().replaceAll('-', '');
          await ServiceCategoryModel.create([
            { key: `page_${suffix}_a`, name: 'Page A', active: true, sortOrder: 0 },
            { key: `page_${suffix}_b`, name: 'Page B', active: true, sortOrder: 0 },
            { key: `page_${suffix}_c`, name: 'Page C', active: true, sortOrder: 0 },
          ]);
          const first = await request(http)
            .get('/api/v1/services/categories?page=1&pageSize=1')
            .expect(200);
          const second = await request(http)
            .get('/api/v1/services/categories?page=2&pageSize=1')
            .expect(200);
          const all = await request(http)
            .get('/api/v1/services/categories?page=1&pageSize=100')
            .expect(200);
          assert.equal(first.body.items.length, 1);
          assert.equal(second.body.items.length, 1);
          assert.equal(first.body.total, second.body.total);
          assert.equal(String(first.body.items[0]._id), String(all.body.items[0]._id));
          assert.equal(String(second.body.items[0]._id), String(all.body.items[1]._id));
          assert.notEqual(String(first.body.items[0]._id), String(second.body.items[0]._id));
          assert.equal(first.body.page, 1);
          assert.equal(second.body.page, 2);
          const beyond = await request(http)
            .get('/api/v1/services/categories?page=999&pageSize=1')
            .expect(200);
          assert.deepEqual(beyond.body.items, []);
          assert.equal(beyond.body.total, first.body.total);
          await request(http).get('/api/v1/services/categories?page=1&pageSize=101').expect(400);
        },
      );

      await t.test('equivalent service category names reuse one normalized category', async () => {
        const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
        const createService = async (key: string, category: string) => {
          const response = await request(http)
            .post('/api/v1/admin/services')
            .set('x-test-session', 'catalogue-manager')
            .send({
              key,
              name: `Category reuse ${key}`,
              category,
              description: '',
              basePricePaise: null,
              costPaise: null,
              gstRateBps: 0,
              requiredDocuments: [],
              turnaroundHours: null,
              active: true,
            });
          assert.equal(response.status, 201, JSON.stringify(response.body));
        };
        await createService(`category_${suffix}_one`, `  M5-02 Category ${suffix}  `);
        await createService(`category_${suffix}_two`, `M5 02 Category ${suffix}`);
        const key = `m5_02_category_${suffix}`.toLowerCase();
        assert.equal(await ServiceCategoryModel.countDocuments({ key }), 1);
      });

      await t.test(
        'category creation through service management denies unauthorized actors without writes',
        async () => {
          const category = `denied_${randomUUID().replaceAll('-', '')}`;
          const payload = {
            key: `denied_${randomUUID().replaceAll('-', '').slice(0, 12)}`,
            name: 'Denied category service',
            category,
            description: '',
            basePricePaise: null,
            costPaise: null,
            gstRateBps: 0,
            requiredDocuments: [],
            turnaroundHours: null,
            active: true,
          };
          await request(http).post('/api/v1/admin/services').send(payload).expect(401);
          await request(http)
            .post('/api/v1/admin/services')
            .set('x-test-session', 'catalogue-reader')
            .send(payload)
            .expect(403);
          await request(http)
            .post('/api/v1/admin/services')
            .set('x-test-session', 'catalogue-partner')
            .send(payload)
            .expect(403);
          const key = category
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '_')
            .replace(/^_+|_+$/g, '');
          assert.equal(await ServiceCategoryModel.countDocuments({ key }), 0);
        },
      );

      await t.test(
        'active unpriced services remain admin-configurable but are not public or partner-orderable',
        async () => {
          const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
          const pending = await request(http)
            .post('/api/v1/admin/services')
            .set('x-test-session', 'catalogue-manager')
            .send({
              key: `pending_${suffix}`,
              name: 'Pending price test service',
              category: 'Pending price checks',
              basePricePaise: null,
              costPaise: null,
              gstRateBps: 0,
              active: true,
            })
            .expect(201);
          const pendingId = pending.body.service._id as string;
          const adminList = await request(http)
            .get('/api/v1/admin/services')
            .set('x-test-session', 'catalogue-manager')
            .expect(200);
          const adminService = adminList.body.items.find(
            (item: { _id: string }) => item._id === pendingId,
          );
          assert.ok(adminService);
          assert.equal(adminService.basePricePaise, null);

          await request(http)
            .put(`/api/v1/admin/forms/${pendingId}`)
            .set('x-test-session', 'catalogue-manager')
            .send({
              expectedVersion: 0,
              fields: [
                { key: 'customer_name', label: 'Customer name', type: 'text', required: true },
              ],
            })
            .expect(200);
          const publicList = await request(http).get('/api/v1/services').expect(200);
          const publicIds = publicList.body.items.map((item: { _id: string }) => item._id);
          assert.equal(publicIds.includes(pendingId), false);
          assert.ok(publicIds.includes(serviceId));
          await request(http)
            .get(`/api/v1/services/${pendingId}/form`)
            .set('x-test-session', 'catalogue-partner')
            .expect(404);
        },
      );
      await t.test('draft submission reserves the approved base price once', async () => {
        const draft = await request(http)
          .post('/api/v1/partner/orders/drafts')
          .set('x-test-session', 'catalogue-partner')
          .send({
            serviceId,
            formVersion: 1,
            idempotencyKey: randomUUID(),
            customer: { name: 'Synthetic hold customer' },
            answers: { customer_name: 'Synthetic hold customer' },
          })
          .expect(201);
        const orderId = new mongoose.Types.ObjectId(draft.body.id as string);
        const order = await OrderModel.findById(orderId).orFail();
        const url = `/api/v1/partner/orders/drafts/${orderId}/submit`;
        const submit = () => request(http).post(url).set('x-test-session', 'catalogue-partner');
        await request(http).post(url).expect(401);
        await request(http).post(url).set('x-test-session', 'catalogue-partner-reader').expect(403);
        const priorNodeEnv = process.env.NODE_ENV;
        let outOfScope;
        try {
          process.env.NODE_ENV = 'test';
          outOfScope = await request(http).post(url).set('x-test-session', 'catalogue-partner-two');
        } finally {
          if (priorNodeEnv === undefined) delete process.env.NODE_ENV;
          else process.env.NODE_ENV = priorNodeEnv;
        }
        assert.equal(outOfScope.status, 404);
        await submit().expect(409);
        const wallets = db.collection('wallets');
        await wallets.insertOne({
          partnerId: order.partnerId,
          balancePaise: 124999,
          heldPaise: 0,
          status: 'active',
          currency: 'INR',
        });
        await submit().expect(409);
        assert.equal((await OrderModel.findById(orderId))?.status, 'draft');
        await wallets.updateOne({ partnerId: order.partnerId }, { $set: { balancePaise: 125000 } });
        const pricing = await ServicePricingModel.findOne({
          serviceId: order.serviceId,
          pricingApproved: true,
        }).orFail();
        await ServicePricingModel.updateOne(
          { _id: pricing._id },
          { $set: { approvedFormVersion: 2 } },
        );
        await submit().expect(409);
        await ServicePricingModel.updateOne(
          { _id: pricing._id },
          { $set: { approvedFormVersion: 1 } },
        );
        const testEnvironment = process.env.NODE_ENV;
        try {
          process.env.NODE_ENV = 'production';
          await submit().expect(409);
        } finally {
          if (testEnvironment === undefined) delete process.env.NODE_ENV;
          else process.env.NODE_ENV = testEnvironment;
        }
        const originalEventCreate = OrderEventModel.create;
        try {
          OrderEventModel.create = (async () => {
            throw new Error('Synthetic submission event failure.');
          }) as typeof OrderEventModel.create;
          await submit().expect(500);
        } finally {
          OrderEventModel.create = originalEventCreate;
        }
        assert.equal((await OrderModel.findById(orderId))?.status, 'draft');
        assert.equal((await wallets.findOne({ partnerId: order.partnerId }))?.heldPaise, 0);
        assert.equal(await db.collection('order_holds').countDocuments({ orderId }), 0);
        const results = await Promise.all([submit().expect(200), submit().expect(200)]);
        assert.equal(results[0].body.totalPaise, 125000);
        assert.deepEqual(results[0].body, results[1].body);
        assert.equal(await db.collection('order_holds').countDocuments({ orderId }), 1);
        assert.equal(
          await OrderEventModel.countDocuments({ orderId, event: 'draft_submitted' }),
          1,
        );
        const wallet = await wallets.findOne({ partnerId: order.partnerId });
        assert.equal(wallet?.heldPaise, 125000);
        assert.equal(wallet?.balancePaise, 125000);
        assert.ok(wallet);
        const debit = async () => {
          const session = await mongoose.startSession();
          try {
            return await session.withTransaction(() =>
              app!.get(WalletRepository).applyManualAdjustment(
                {
                  kind: 'admin',
                  userId: String(manager._id),
                  roleKeys: [],
                  permissions: new Set(['wallet.adjust']),
                },
                {
                  walletId: wallet._id,
                  partnerId: order.partnerId,
                  direction: 'debit',
                  amountPaise: 1,
                },
                session,
              ),
            );
          } finally {
            await session.endSession();
          }
        };
        await assert.rejects(debit(), /available balance/);
        await ServicePricingModel.updateOne({ _id: pricing._id }, { $set: { pricePaise: 130000 } });
        assert.deepEqual((await submit().expect(200)).body, results[0].body);
        const detail = await request(http)
          .get(`/api/v1/partner/orders/${orderId}`)
          .set('x-test-session', 'catalogue-partner')
          .expect(200);
        assert.equal(detail.body.order.status, 'submitted');
        assert.equal(detail.body.order.totalPaise, 125000);
        const competing = await request(http)
          .post('/api/v1/partner/orders/drafts')
          .set('x-test-session', 'catalogue-partner')
          .send({
            serviceId,
            formVersion: 1,
            idempotencyKey: randomUUID(),
            customer: { name: 'Competing hold customer' },
            answers: { customer_name: 'Competing hold customer' },
          })
          .expect(201);
        await wallets.updateOne({ _id: wallet._id }, { $set: { balancePaise: 255000 } });
        const [reservation, adjustment] = await Promise.all([
          request(http)
            .post(`/api/v1/partner/orders/drafts/${competing.body.id as string}/submit`)
            .set('x-test-session', 'catalogue-partner'),
          debit().then(
            () => true,
            (error: unknown) => {
              assert.match(String(error), /available balance/);
              return false;
            },
          ),
        ]);
        assert.equal(reservation.status, adjustment ? 409 : 200);
        const afterRace = await wallets.findOne({ _id: wallet._id });
        assert.equal(afterRace?.heldPaise, adjustment ? 125000 : 255000);
        assert.equal(afterRace?.balancePaise, adjustment ? 254999 : 255000);
        assert.equal(
          await db.client
            .db(`${databaseName}_immutable`)
            .collection('ledger_entries')
            .countDocuments({ referenceType: 'order' }),
          0,
        );
        const assignment = `/api/v1/admin/orders/${orderId}/assign`;
        const payload = { processorId: String(manager._id), reason: 'Ready for processing' };
        await request(http).post(assignment).send(payload).expect(401);
        await request(http)
          .post(assignment)
          .set('x-test-session', 'catalogue-manager')
          .send(payload)
          .expect(403);
        await RoleModel.updateOne(
          { _id: managerRole._id },
          { $addToSet: { permissions: 'orders.process' } },
        );
        const assign = () =>
          request(http).post(assignment).set('x-test-session', 'catalogue-manager').send(payload);
        await request(http)
          .post(assignment)
          .set('x-test-session', 'catalogue-manager')
          .send({ ...payload, processorId: String(partnerUser._id) })
          .expect(409);
        try {
          OrderEventModel.create = (async () => {
            throw new Error('Synthetic assignment event failure.');
          }) as typeof OrderEventModel.create;
          await assign().expect(500);
        } finally {
          OrderEventModel.create = originalEventCreate;
        }
        assert.equal((await OrderModel.findById(orderId))?.status, 'submitted');
        const [firstAssignment, replayAssignment] = await Promise.all([
          assign().expect(200),
          assign().expect(200),
        ]);
        assert.equal(firstAssignment.body.status, 'assigned');
        assert.equal(firstAssignment.body.assignedTo, String(manager._id));
        assert.ok(firstAssignment.body.slaStartedAt);
        assert.deepEqual(firstAssignment.body, replayAssignment.body);
        assert.equal(await OrderEventModel.countDocuments({ orderId, event: 'order_assigned' }), 1);
        await request(http)
          .get(`/api/v1/partner/orders/${orderId}`)
          .set('x-test-session', 'catalogue-partner-two')
          .expect(404);
        const assignedDetail = await request(http)
          .get(`/api/v1/partner/orders/${orderId}`)
          .set('x-test-session', 'catalogue-partner')
          .expect(200);
        assert.equal(assignedDetail.body.order.status, 'assigned');
        assert.equal('assignedTo' in assignedDetail.body.order, false);
        const start = `/api/v1/admin/orders/${orderId}/start`;
        await request(http).post(start).expect(401);
        await request(http).post(start).set('x-test-session', 'catalogue-partner').expect(403);
        await RoleModel.updateOne(
          { _id: readerRole._id },
          { $addToSet: { permissions: 'orders.process' } },
        );
        await request(http).post(start).set('x-test-session', 'catalogue-reader').expect(404);
        const begin = () => request(http).post(start).set('x-test-session', 'catalogue-manager');
        try {
          OrderEventModel.create = (async () => {
            throw new Error('Synthetic start failure.');
          }) as typeof OrderEventModel.create;
          await begin().expect(500);
        } finally {
          OrderEventModel.create = originalEventCreate;
        }
        assert.equal((await OrderModel.findById(orderId))?.status, 'assigned');
        const [started, repeated] = await Promise.all([begin().expect(200), begin().expect(200)]);
        assert.equal(started.body.status, 'in_process');
        assert.equal(started.body.slaStartedAt, firstAssignment.body.slaStartedAt);
        assert.deepEqual(started.body, repeated.body);
        assert.equal(await OrderEventModel.countDocuments({ orderId, event: 'order_started' }), 1);

        const queryPath = `/api/v1/admin/orders/${orderId}/query`;
        const dueAt = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
        await request(http).post(queryPath).send({ reason: 'Need a document', dueAt }).expect(401);
        await request(http)
          .post(queryPath)
          .set('x-test-session', 'catalogue-partner')
          .send({ reason: 'Need a document', dueAt })
          .expect(403);
        await request(http)
          .post(queryPath)
          .set('x-test-session', 'catalogue-reader')
          .send({ reason: 'Need a document', dueAt })
          .expect(404);
        await begin().expect(200);
        await request(http)
          .post(queryPath)
          .set('x-test-session', 'catalogue-manager')
          .send({ reason: '   ', dueAt })
          .expect(400);
        const originalQueryEventCreate = OrderEventModel.create;
        try {
          OrderEventModel.create = (async () => {
            throw new Error('Synthetic query event failure.');
          }) as typeof OrderEventModel.create;
          await request(http)
            .post(queryPath)
            .set('x-test-session', 'catalogue-manager')
            .send({ reason: 'Need a document', dueAt })
            .expect(500);
        } finally {
          OrderEventModel.create = originalQueryEventCreate;
        }
        assert.equal((await OrderModel.findById(orderId))?.status, 'in_process');
        const [firstQuery, replayQuery] = await Promise.all([
          request(http)
            .post(queryPath)
            .set('x-test-session', 'catalogue-manager')
            .send({ reason: '  Need a document  ', dueAt })
            .expect(200),
          request(http)
            .post(queryPath)
            .set('x-test-session', 'catalogue-manager')
            .send({ reason: '  Need a document  ', dueAt })
            .expect(200),
        ]);
        assert.equal(firstQuery.body.status, 'query');
        assert.equal(firstQuery.body.queryReason, 'Need a document');
        assert.equal(firstQuery.body.queryDueAt, dueAt);
        assert.equal(firstQuery.body.slaPausedAt, firstQuery.body.queryAt);
        assert.equal(firstQuery.body.slaStartedAt, firstAssignment.body.slaStartedAt);
        assert.deepEqual(firstQuery.body, replayQuery.body);
        assert.equal(await OrderEventModel.countDocuments({ orderId, event: 'order_query' }), 1);
        const queriedDetail = await request(http)
          .get(`/api/v1/partner/orders/${orderId}`)
          .set('x-test-session', 'catalogue-partner')
          .expect(200);
        assert.equal(queriedDetail.body.order.status, 'query');

        const resumePath = `/api/v1/partner/orders/${orderId}/resume`;
        await request(http).post(resumePath).send({ reason: 'Documents uploaded' }).expect(401);
        await request(http)
          .post(resumePath)
          .set('x-test-session', 'catalogue-partner-reader')
          .send({ reason: 'Documents uploaded' })
          .expect(403);
        await request(http)
          .post(resumePath)
          .set('x-test-session', 'catalogue-partner-two')
          .send({ reason: 'Documents uploaded' })
          .expect(404);
        await request(http)
          .post(resumePath)
          .set('x-test-session', 'catalogue-partner')
          .send({ reason: '   ' })
          .expect(400);
        const originalResumeEventCreate = OrderEventModel.create;
        try {
          OrderEventModel.create = (async () => {
            throw new Error('Synthetic resume event failure.');
          }) as typeof OrderEventModel.create;
          await request(http)
            .post(resumePath)
            .set('x-test-session', 'catalogue-partner')
            .send({ reason: 'Documents uploaded' })
            .expect(500);
        } finally {
          OrderEventModel.create = originalResumeEventCreate;
        }
        assert.equal((await OrderModel.findById(orderId))?.status, 'query');
        const [firstResume, replayResume] = await Promise.all([
          request(http)
            .post(resumePath)
            .set('x-test-session', 'catalogue-partner')
            .send({ reason: '  Documents uploaded  ' })
            .expect(200),
          request(http)
            .post(resumePath)
            .set('x-test-session', 'catalogue-partner')
            .send({ reason: '  Documents uploaded  ' })
            .expect(200),
        ]);
        assert.equal(firstResume.body.status, 'in_process');
        assert.equal(firstResume.body.slaStartedAt, firstAssignment.body.slaStartedAt);
        assert.equal(firstResume.body.queryDueAt, dueAt);
        assert.ok(firstResume.body.slaResumedAt);
        assert.deepEqual(firstResume.body, replayResume.body);
        assert.equal(await OrderEventModel.countDocuments({ orderId, event: 'order_resumed' }), 1);
        const resumedDetail = await request(http)
          .get(`/api/v1/partner/orders/${orderId}`)
          .set('x-test-session', 'catalogue-partner')
          .expect(200);
        assert.equal(resumedDetail.body.order.status, 'in_process');
        const { CommissionRuleModel, CommissionEntryModel } =
          await import('../src/modules/commissions/commission.models');
        await request(http)
          .post(`/api/v1/admin/orders/${orderId}/complete`)
          .set('x-test-session', 'catalogue-manager')
          .send({ documentIds: [] })
          .expect(409);
        await CommissionRuleModel.create({
          serviceId: order.serviceId,
          partnerId: order.partnerId,
          rateBps: 500,
          effectiveFrom: new Date('2026-01-01'),
          approvedAt: new Date('2026-01-01'),
          version: 1,
          active: true,
        });
        const output = await db.collection('order_documents').insertOne({
          orderId,
          partnerId: wallet.partnerId,
          visibility: 'private',
          status: 'completed',
        });
        const complete = () =>
          request(http)
            .post(`/api/v1/admin/orders/${orderId}/complete`)
            .set('x-test-session', 'catalogue-manager')
            .send({ documentIds: [String(output.insertedId)] });
        await request(http)
          .post(`/api/v1/admin/orders/${orderId}/complete`)
          .send({ documentIds: [String(output.insertedId)] })
          .expect(401);
        await request(http)
          .post(`/api/v1/admin/orders/${orderId}/complete`)
          .set('x-test-session', 'catalogue-partner')
          .send({ documentIds: [String(output.insertedId)] })
          .expect(403);
        await request(http)
          .post(`/api/v1/admin/orders/${orderId}/complete`)
          .set('x-test-session', 'catalogue-reader')
          .send({ documentIds: [String(output.insertedId)] })
          .expect(404);
        const beforeCompletion = await db.collection('wallets').findOne({ _id: wallet._id });
        const [first, replay] = await Promise.all([complete(), complete()]);
        assert.equal(first.status, 200);
        assert.equal(replay.status, 200);
        assert.equal(first.body.status, 'completed');
        assert.deepEqual(first.body, replay.body);
        assert.equal((await OrderModel.findById(orderId))?.status, 'completed');
        assert.equal(
          await db.collection('order_holds').countDocuments({ orderId, status: 'active' }),
          0,
        );
        assert.equal(await db.collection('invoices').countDocuments({ orderId, kind: 'order' }), 1);
        assert.equal(await CommissionEntryModel.countDocuments({ orderId, type: 'commission' }), 1);
        assert.equal(
          await db.client
            .db(`${databaseName}_immutable`)
            .collection('ledger_entries')
            .countDocuments({ referenceType: 'order', referenceId: orderId }),
          1,
        );
        assert.equal(
          await db.client
            .db(`${databaseName}_immutable`)
            .collection('ledger_entries')
            .countDocuments({ referenceType: 'commission', referenceId: orderId }),
          1,
        );
        assert.equal(
          await AuditModel.countDocuments({ action: 'order.completed', entityId: String(orderId) }),
          1,
        );
        assert.equal(
          await OrderEventModel.countDocuments({ orderId, event: 'order_completed' }),
          1,
        );
        const afterWallet = await db.collection('wallets').findOne({ _id: wallet._id });
        assert.equal(afterWallet?.heldPaise, 0);
        assert.equal(
          afterWallet?.balancePaise,
          (beforeCompletion?.balancePaise ?? 0) - 125000 + 6250,
        );

        const secondOrderId = new mongoose.Types.ObjectId();
        await OrderModel.create({
          _id: secondOrderId,
          partnerId: order.partnerId,
          idempotencyKey: randomUUID(),
          requestHash: randomUUID().replaceAll('-', '').padEnd(64, '0').slice(0, 64),
          serviceId: order.serviceId,
          serviceSnapshot: order.serviceSnapshot,
          customer: { name: 'Rollback customer' },
          formSnapshot: order.formSnapshot,
          pricingRevision: 1,
          totalPaise: 125000,
          status: 'in_process',
          assignedTo: manager._id,
          createdBy: manager._id,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
        await db.collection('order_holds').insertOne({
          orderId: secondOrderId,
          walletId: wallet._id,
          partnerId: order.partnerId,
          amountPaise: 125000,
          pricingRevision: 1,
          status: 'active',
        });
        await db.collection('order_documents').insertOne({
          orderId: secondOrderId,
          partnerId: order.partnerId,
          visibility: 'private',
          status: 'completed',
        });
        await db
          .collection('wallets')
          .updateOne({ _id: wallet._id }, { $set: { balancePaise: 131250, heldPaise: 125000 } });
        const originalCompletionEventCreate = OrderEventModel.create;
        try {
          OrderEventModel.create = (async (docs: unknown) => {
            if (Array.isArray(docs) && (docs[0] as { event?: string })?.event === 'order_completed')
              throw new Error('Synthetic completion event failure.');
            return originalCompletionEventCreate.call(OrderEventModel, docs as never);
          }) as typeof OrderEventModel.create;
          await request(http)
            .post(`/api/v1/admin/orders/${secondOrderId}/complete`)
            .set('x-test-session', 'catalogue-manager')
            .send({})
            .expect(500);
        } finally {
          OrderEventModel.create = originalCompletionEventCreate;
        }
        assert.equal((await OrderModel.findById(secondOrderId))?.status, 'in_process');
        assert.equal(
          await db
            .collection('order_holds')
            .countDocuments({ orderId: secondOrderId, status: 'active' }),
          1,
        );
        assert.equal(await db.collection('invoices').countDocuments({ orderId: secondOrderId }), 0);
        assert.equal(await CommissionEntryModel.countDocuments({ orderId: secondOrderId }), 0);

        const rejectOrderId = new mongoose.Types.ObjectId();
        await OrderModel.create({
          _id: rejectOrderId,
          partnerId: order.partnerId,
          idempotencyKey: randomUUID(),
          requestHash: randomUUID().replaceAll('-', '').padEnd(64, '0').slice(0, 64),
          serviceId: order.serviceId,
          serviceSnapshot: order.serviceSnapshot,
          customer: { name: 'Rejection customer' },
          formSnapshot: order.formSnapshot,
          pricingRevision: 1,
          totalPaise: 125000,
          status: 'assigned',
          assignedTo: manager._id,
          createdBy: manager._id,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
        await db.collection('order_holds').insertOne({
          orderId: rejectOrderId,
          walletId: wallet._id,
          partnerId: order.partnerId,
          amountPaise: 125000,
          pricingRevision: 1,
          status: 'active',
        });
        await db
          .collection('wallets')
          .updateOne({ _id: wallet._id }, { $set: { balancePaise: 131250, heldPaise: 125000 } });
        const reject = () =>
          request(http)
            .post(`/api/v1/admin/orders/${rejectOrderId}/reject`)
            .set('x-test-session', 'catalogue-manager')
            .send({ reason: '\u0000  Customer unavailable\n' });
        await request(http)
          .post(`/api/v1/admin/orders/${rejectOrderId}/reject`)
          .set('x-test-session', 'catalogue-partner')
          .send({ reason: 'No access' })
          .expect(403);
        const [firstReject, replayReject] = await Promise.all([reject(), reject()]);
        assert.equal(firstReject.status, 200);
        assert.equal(replayReject.status, 200);
        assert.deepEqual(firstReject.body, replayReject.body);
        assert.equal(firstReject.body.status, 'rejected');
        assert.equal((await OrderModel.findById(rejectOrderId))?.status, 'rejected');
        assert.equal(
          await db
            .collection('order_holds')
            .countDocuments({ orderId: rejectOrderId, status: 'active' }),
          0,
        );
        assert.equal(
          await db
            .collection('order_holds')
            .countDocuments({ orderId: rejectOrderId, status: 'released' }),
          1,
        );
        assert.equal(
          await db.client
            .db(`${databaseName}_immutable`)
            .collection('ledger_entries')
            .countDocuments({ referenceId: rejectOrderId, type: 'order_hold_release' }),
          1,
        );
        assert.equal(
          await OrderEventModel.countDocuments({ orderId: rejectOrderId, event: 'order_rejected' }),
          1,
        );
        assert.equal((await db.collection('wallets').findOne({ _id: wallet._id }))?.heldPaise, 0);
      });

      await t.test(
        'M6-08 completes one synthetic order per category in the isolated database',
        async () => {
          const { CommissionRuleModel } =
            await import('../src/modules/commissions/commission.models');
          const suffix = randomUUID().replaceAll('-', '').slice(0, 10);
          const categories = [`m608-${suffix}-gst`, `m608-${suffix}-registration`];
          const services = [] as Array<{ id: string; category: string; key: string }>;
          for (const [index, category] of categories.entries()) {
            const categoryKey = category.replaceAll('-', '_');
            await ServiceCategoryModel.create({
              key: categoryKey,
              name: `SYNTHETIC M6-08 ${category}`,
              active: true,
              sortOrder: index,
            });
            const service = await CatalogueServiceModel.create({
              key: `m608_${suffix}_${index}`,
              name: `SYNTHETIC M6-08 service ${index}`,
              category,
              description: 'Synthetic isolated lifecycle fixture.',
              basePricePaise: 1000 + index,
              costPaise: 500,
              gstRateBps: 0,
              requiredDocuments: ['synthetic-id'],
              turnaroundHours: 24,
              active: true,
              needsReview: false,
            });
            await ServiceFormModel.create({
              serviceId: service._id,
              latestVersion: 1,
              versions: [
                {
                  version: 1,
                  fields: [
                    { key: 'customer_name', label: 'Customer name', type: 'text', required: true },
                  ],
                  published: true,
                  createdAt: new Date(),
                },
              ],
            });
            await ServicePricingModel.create({
              serviceId: service._id,
              revision: 1,
              pricePaise: 1000 + index,
              gstRateBps: 0,
              taxTreatmentCode: 'SYNTHETIC_M608',
              effectiveFrom: new Date('2026-01-01T00:00:00.000Z'),
              pricingApproved: true,
              approvedBy: pricingApprover._id,
              approvedAt: new Date(),
              approvedFormVersion: 1,
              formApprovedBy: pricingApprover._id,
              formApprovedAt: new Date(),
              createdBy: manager._id,
            });
            services.push({ id: String(service._id), category, key: service.key });
          }

          const lifecycleWallets = db.collection('wallets');
          await lifecycleWallets.updateOne(
            { partnerId: partner._id },
            { $set: { balancePaise: 1_000_000, heldPaise: 0, status: 'active', currency: 'INR' } },
            { upsert: true },
          );
          const completedIds: string[] = [];
          for (const [index, service] of services.entries()) {
            const idempotencyKey = `m608-${suffix}-${index}`;
            const draft = await request(http)
              .post('/api/v1/partner/orders/drafts')
              .set('x-test-session', 'catalogue-partner')
              .send({
                serviceId: service.id,
                formVersion: 1,
                idempotencyKey,
                customer: { name: `SYNTHETIC M6-08 ${service.category}` },
                answers: { customer_name: `SYNTHETIC M6-08 ${service.category}` },
              })
              .expect(201);
            assert.equal(draft.body.status, 'draft');
            assert.equal(draft.body.formSnapshot.version, 1);
            const orderId = draft.body.id as string;
            const submit = await request(http)
              .post(`/api/v1/partner/orders/drafts/${orderId}/submit`)
              .set('x-test-session', 'catalogue-partner')
              .expect(200);
            assert.equal(submit.body.status, 'submitted');
            assert.equal(submit.body.totalPaise, 1000 + index);
            await request(http)
              .post(`/api/v1/admin/orders/${orderId}/assign`)
              .set('x-test-session', 'catalogue-manager')
              .send({ processorId: String(manager._id), reason: 'Synthetic processing' })
              .expect(200);
            await request(http)
              .post(`/api/v1/admin/orders/${orderId}/start`)
              .set('x-test-session', 'catalogue-manager')
              .expect(200);
            await CommissionRuleModel.create({
              serviceId: new mongoose.Types.ObjectId(service.id),
              partnerId: partner._id,
              rateBps: 100,
              effectiveFrom: new Date('2026-01-01'),
              approvedAt: new Date('2026-01-01'),
              version: 1,
              active: true,
            });
            const output = await db.collection('order_documents').insertOne({
              orderId: new mongoose.Types.ObjectId(orderId),
              partnerId: partner._id,
              visibility: 'private',
              status: 'completed',
            });
            const completed = await request(http)
              .post(`/api/v1/admin/orders/${orderId}/complete`)
              .set('x-test-session', 'catalogue-manager')
              .send({ documentIds: [String(output.insertedId)] })
              .expect(200);
            assert.equal(completed.body.status, 'completed');
            assert.equal(
              await db.collection('order_holds').countDocuments({
                orderId: new mongoose.Types.ObjectId(orderId),
                status: 'active',
              }),
              0,
            );
            assert.equal(
              await OrderEventModel.countDocuments({
                orderId: new mongoose.Types.ObjectId(orderId),
                event: 'order_completed',
              }),
              1,
            );
            assert.equal(
              await db.collection('invoices').countDocuments({
                orderId: new mongoose.Types.ObjectId(orderId),
                kind: 'order',
              }),
              1,
            );
            const replay = await request(http)
              .post('/api/v1/partner/orders/drafts')
              .set('x-test-session', 'catalogue-partner')
              .send({
                serviceId: service.id,
                formVersion: 1,
                idempotencyKey,
                customer: { name: `SYNTHETIC M6-08 ${service.category}` },
                answers: { customer_name: `SYNTHETIC M6-08 ${service.category}` },
              })
              .expect(200);
            assert.equal(replay.body.id, orderId);
            completedIds.push(orderId);
          }
          assert.equal(new Set(completedIds).size, categories.length);
          assert.equal(
            await OrderModel.countDocuments({
              _id: { $in: completedIds.map((id) => new mongoose.Types.ObjectId(id)) },
              status: 'completed',
            }),
            categories.length,
          );
        },
      );
    } finally {
      if (previousEnvironment === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previousEnvironment;
      await app?.close();
      await mongoose.disconnect();
    }
  },
);
