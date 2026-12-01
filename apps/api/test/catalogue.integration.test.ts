import 'reflect-metadata';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { Module } from '@nestjs/common';
import { APP_GUARD, NestFactory, Reflector } from '@nestjs/core';
import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import request from 'supertest';

const testUri = process.env.MONGODB_TEST_URI;
const require = createRequire(__filename);
const migration = require('../migrations/202612010023-service-catalogue.js') as {
  up(db: NonNullable<typeof mongoose.connection.db>): Promise<void>;
};

test(
  'catalogue and service forms are audited, versioned, public-safe, and permission guarded in MongoDB',
  {
    skip: testUri ? false : 'Set MONGODB_TEST_URI to a test-only MongoDB replica set.',
  },
  async () => {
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
      { CatalogueServiceModel, ServiceCategoryModel, ServiceFormModel },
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
      import('../src/modules/partners/models'),
    ]);
    const sessions = new Map<string, { userId: string; kind: 'admin' | 'partner' }>();
    let app: Awaited<ReturnType<typeof NestFactory.create>> | undefined;
    try {
      await mongoose.connect(parsedUri.toString());
      const db = mongoose.connection.db;
      if (!db) throw new Error('Test MongoDB connection has no database handle.');
      await migration.up(db);
      await Promise.all([
        AuditModel.init(),
        RoleModel.init(),
        UserModel.init(),
        CatalogueServiceModel.init(),
        ServiceCategoryModel.init(),
        ServiceFormModel.init(),
        PartnerModel.init(),
        PartnerUserModel.init(),
      ]);
      const managerRole = await RoleModel.create({
        key: `catalogue-manager-${randomUUID()}`,
        name: 'Catalogue manager',
        kind: 'admin',
        permissions: ['services.read', 'services.manage'],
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
        permissions: ['services.read'],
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
      await PartnerUserModel.create({
        partnerId: partner._id,
        userId: partnerUser._id,
        role: 'owner',
        staffPermissions: [],
        status: 'active',
      });
      sessions.set('catalogue-manager', { userId: String(manager._id), kind: 'admin' });
      sessions.set('catalogue-reader', { userId: String(reader._id), kind: 'admin' });
      sessions.set('catalogue-partner', { userId: String(partnerUser._id), kind: 'partner' });

      class CatalogueTestModule {}
      Module({
        controllers: [CatalogueController, AdminCatalogueController],
        providers: [
          CatalogueRepository,
          CatalogueService,
          AuditService,
          PermissionGuard,
          PartnersRepository,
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
          name: 'Tax filing support',
          category: 'Tax and compliance',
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
      assert.equal(
        'costPaise' in (await request(http).get('/api/v1/services').expect(200)).body.items[0],
        false,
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
        .put(`/api/v1/admin/forms/${serviceId}`)
        .set('x-test-session', 'catalogue-manager')
        .send({
          expectedVersion: 0,
          fields: [{ key: 'customer_name', label: 'Customer name', type: 'text', required: true }],
        })
        .expect(200)
        .expect(({ body }) => assert.equal(body.version, 1));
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
      await request(http)
        .get('/api/v1/admin/forms')
        .set('x-test-session', 'catalogue-partner')
        .expect(403);
      assert.ok(await AuditModel.exists({ action: 'service.created', entityId: serviceId }));
      assert.ok(
        await AuditModel.exists({ action: 'service.form_version_created', entityId: serviceId }),
      );
    } finally {
      await app?.close();
      await mongoose.disconnect();
    }
  },
);
