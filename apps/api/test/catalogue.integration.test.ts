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
    } finally {
      await app?.close();
      await mongoose.disconnect();
    }
  },
);
