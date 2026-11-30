import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { Module } from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { NestFactory } from '@nestjs/core';
import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import request from 'supertest';

const testUri = process.env.MONGODB_TEST_URI;

test(
  'plan management is permission guarded, audited transactionally, and preserves invoice snapshots in MongoDB',
  { skip: testUri ? false : 'Set MONGODB_TEST_URI to a test-only MongoDB replica set.' },
  async () => {
    if (!testUri) throw new Error('MONGODB_TEST_URI is required.');
    const parsedUri = new URL(testUri);
    assert.match(parsedUri.pathname, /(?:^|_)test(?:_|$)/i);
    const databaseName = `crm_test_plan_admin_${randomUUID().replaceAll('-', '')}`;
    parsedUri.pathname = `/${databaseName}`;
    process.env.MONGODB_IMMUTABLE_DATABASE = `${databaseName}_immutable`;

    const [
      { AdminPlanController, BillingController },
      { PlanRepository },
      { PlanManagementService },
      { PlanQuoteService },
      { InvoiceRepository },
      { AuditService },
      { PermissionGuard },
      { SessionService },
      { PartnersRepository },
      { AuditModel, RoleModel, UserModel },
      { InvoiceModel, PlanModel },
      { PlanIdEntitlementModel },
      { PlanIdAllocationRepository },
      { PlanIdAllocationService },
    ] = await Promise.all([
      import('../src/modules/billing/billing.controller'),
      import('../src/modules/billing/plan.repository'),
      import('../src/modules/billing/plan-management.service'),
      import('../src/modules/billing/plan-quote.service'),
      import('../src/modules/billing/invoice.repository'),
      import('../src/modules/identity/audit.service'),
      import('../src/modules/identity/permission.guard'),
      import('../src/modules/identity/session.service'),
      import('../src/modules/partners/partners.repository'),
      import('../src/modules/identity/models'),
      import('../src/modules/billing/models'),
      import('../src/modules/billing/plan-id-allocation.models'),
      import('../src/modules/billing/plan-id-allocation.repository'),
      import('../src/modules/billing/plan-id-allocation.service'),
    ]);

    const sessions = new Map<string, { userId: string; kind: 'admin' | 'partner' }>();
    let app: Awaited<ReturnType<typeof NestFactory.create>> | undefined;
    try {
      await mongoose.connect(parsedUri.toString());
      await Promise.all([
        AuditModel.init(),
        RoleModel.init(),
        UserModel.init(),
        PlanModel.init(),
        InvoiceModel.init(),
        PlanIdEntitlementModel.init(),
      ]);

      const managerRole = await RoleModel.create({
        key: `plan-manager-${randomUUID()}`,
        name: 'Plan manager',
        kind: 'admin',
        permissions: ['plans.manage', 'plans.read'],
        system: false,
      });
      const limitedRole = await RoleModel.create({
        key: `plan-limited-${randomUUID()}`,
        name: 'Plan reader',
        kind: 'admin',
        permissions: ['plans.read'],
        system: false,
      });
      const partnerRole = await RoleModel.create({
        key: `plan-partner-${randomUUID()}`,
        name: 'Partner',
        kind: 'partner',
        permissions: ['plans.read'],
        system: false,
      });
      const manager = await UserModel.create({
        email: `plan-manager-${randomUUID()}@example.test`,
        name: 'Plan Manager',
        passwordHash: 'unused',
        kind: 'admin',
        status: 'active',
        roleIds: [managerRole._id],
        totpEnabled: true,
        failedLogins: 0,
      });
      const limited = await UserModel.create({
        email: `plan-limited-${randomUUID()}@example.test`,
        name: 'Plan Reader',
        passwordHash: 'unused',
        kind: 'admin',
        status: 'active',
        roleIds: [limitedRole._id],
        totpEnabled: true,
        failedLogins: 0,
      });
      const partner = await UserModel.create({
        email: `plan-partner-${randomUUID()}@example.test`,
        name: 'Partner User',
        passwordHash: 'unused',
        kind: 'partner',
        status: 'active',
        roleIds: [partnerRole._id],
        totpEnabled: true,
        failedLogins: 0,
      });
      sessions.set('plan-manager', { userId: String(manager._id), kind: 'admin' });
      sessions.set('plan-limited', { userId: String(limited._id), kind: 'admin' });
      sessions.set('plan-partner', { userId: String(partner._id), kind: 'partner' });

      class PlanManagementTestModule {}
      Module({
        controllers: [AdminPlanController, BillingController],
        providers: [
          PlanRepository,
          PlanManagementService,
          PlanQuoteService,
          InvoiceRepository,
          PlanIdAllocationRepository,
          PlanIdAllocationService,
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
      })(PlanManagementTestModule);
      app = await NestFactory.create(PlanManagementTestModule, { logger: false });
      app.use((req: Request, _res: Response, next: NextFunction) => {
        Object.defineProperty(req, 'ip', { value: '198.51.100.18', configurable: true });
        next();
      });
      app.setGlobalPrefix('api');
      await app.init();
      const http = app.getHttpServer();
      const createBody = {
        key: `  demo-${randomUUID()} `,
        name: '  Starter Plan  ',
        tier: 'retailer',
        priceMinPaise: 10_000,
        priceMaxPaise: 25_000,
        idQuota: 8,
        gstRateBp: 1_800,
        features: { support: 'email' },
      };

      await request(http).post('/api/v1/admin/billing/plans').send(createBody).expect(401);
      await request(http)
        .post('/api/v1/admin/billing/plans')
        .set('x-test-session', 'plan-limited')
        .send(createBody)
        .expect(403);
      await request(http)
        .post('/api/v1/admin/billing/plans')
        .set('x-test-session', 'plan-partner')
        .send(createBody)
        .expect(403);
      await request(http)
        .get('/api/v1/admin/billing/plans')
        .set('x-test-session', 'plan-limited')
        .expect(403);

      const createdResponse = await request(http)
        .post('/api/v1/admin/billing/plans')
        .set('x-test-session', 'plan-manager')
        .send(createBody);
      assert.equal(createdResponse.status, 201, createdResponse.text);
      const created = createdResponse;
      const planId = created.body._id as string;
      assert.match(created.body.key, /^demo-/);
      assert.equal(created.body.name, 'Starter Plan');
      assert.equal(created.body.active, true);

      const duplicate = await request(http)
        .post('/api/v1/admin/billing/plans')
        .set('x-test-session', 'plan-manager')
        .send({ ...createBody, key: created.body.key.toUpperCase() })
        .expect(409);
      assert.match(duplicate.body.message, /already exists/i);
      await request(http)
        .post('/api/v1/admin/billing/plans')
        .set('x-test-session', 'plan-manager')
        .send({ ...createBody, key: `bad-${randomUUID()}`, priceMaxPaise: 1 })
        .expect(400);

      const issuedSnapshot = await InvoiceModel.create({
        number: `draft-app-${randomUUID()}`,
        financialYear: '2026-27',
        kind: 'plan',
        partnerId: new mongoose.Types.ObjectId(),
        planId: new mongoose.Types.ObjectId(planId),
        lines: [{ description: 'Starter Plan', quantity: 1, unitPaise: 20_000, gstRateBp: 1_800 }],
        subtotalPaise: 20_000,
        taxPaise: 3_600,
        totalPaise: 23_600,
        status: 'draft',
      });
      const updated = await request(http)
        .patch(`/api/v1/admin/billing/plans/${planId}`)
        .set('x-test-session', 'plan-manager')
        .send({ name: 'Growth Plan', priceMaxPaise: 30_000 })
        .expect(200);
      assert.equal(updated.body.name, 'Growth Plan');
      await request(http)
        .patch(`/api/v1/admin/billing/plans/${planId}`)
        .set('x-test-session', 'plan-limited')
        .send({ name: 'Unauthorized Edit' })
        .expect(403);
      await request(http)
        .patch(`/api/v1/admin/billing/plans/${planId}`)
        .set('x-test-session', 'plan-manager')
        .send({ priceMinPaise: 40_000 })
        .expect(400);

      const snapshotAfterEdit = await InvoiceModel.findById(issuedSnapshot._id).lean();
      assert.equal(snapshotAfterEdit?.lines[0]?.description, 'Starter Plan');
      await request(http)
        .patch(`/api/v1/admin/billing/plans/${planId}`)
        .set('x-test-session', 'plan-manager')
        .send({ active: false })
        .expect(200);
      const adminPlans = await request(http)
        .get('/api/v1/admin/billing/plans')
        .set('x-test-session', 'plan-manager')
        .expect(200);
      assert.equal(
        adminPlans.body.find((plan: { _id: string }) => plan._id === planId).active,
        false,
      );
      const publicPlans = await request(http)
        .get('/api/v1/billing/plans')
        .set('x-test-session', 'plan-manager')
        .expect(200);
      assert.equal(
        publicPlans.body.some((plan: { _id: string }) => plan._id === planId),
        false,
      );
      await request(http)
        .post(`/api/v1/billing/plans/${planId}/quote`)
        .set('x-test-session', 'plan-manager')
        .send({ amountPaise: 20_000 })
        .expect(404);

      const events = await AuditModel.find({ entity: 'plan', entityId: planId })
        .sort({ createdAt: 1 })
        .lean();
      assert.deepEqual(
        events.map((event) => event.action),
        ['plan.created', 'plan.updated', 'plan.deactivated'],
      );
    } finally {
      if (app) await app.close();
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  },
);
