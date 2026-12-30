import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import mongoose from 'mongoose';
import { NestFactory } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import { authenticator } from 'otplib';
import request from 'supertest';
import type { NextFunction, Request as ExpressRequest, Response as ExpressResponse } from 'express';
import { HttpExceptionFilter } from '../src/common/http-exception.filter';
import { scopeToActor } from '../src/common/actor';
import { requestIdMiddleware } from '../src/common/request-id.middleware';
import { decryptField, hashPassword } from '../src/modules/identity/security';
import { PartnersRepository } from '../src/modules/partners/partners.repository';
import { InvoiceNumberService } from '../src/modules/billing/invoice-number.service';
import { InvoiceModel, PaymentModel } from '../src/modules/billing/models';
import type { Actor } from '../src/common/actor';
import { makePartnerFixture } from './factories/partner.factory';

const testUri = process.env.MONGODB_TEST_URI;

async function waitForHealthy(app: INestApplication) {
  const deadline = Date.now() + 5_000;
  let lastStatus = 0;
  while (Date.now() < deadline) {
    const response = await request(app.getHttpServer()).get('/api/health');
    lastStatus = response.status;
    if (response.status === 200) return response;
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
  assert.fail(`health did not become ready; last status was ${lastStatus}`);
}

test(
  'API readiness and repository partner scoping against a throwaway MongoDB database',
  {
    skip: testUri ? false : 'Set MONGODB_TEST_URI to a test-only MongoDB replica set.',
  },
  async () => {
    if (!testUri) throw new Error('MONGODB_TEST_URI is required for this integration test.');
    const parsedUri = new URL(testUri);
    assert.match(
      parsedUri.pathname,
      /(?:^|_)test(?:_|$)/i,
      'MONGODB_TEST_URI must select a test-only database',
    );
    const databaseName = `crm_test_${randomUUID().replaceAll('-', '')}`;
    const immutableDatabaseName = `${databaseName}_immutable`;
    process.env.MONGODB_IMMUTABLE_DATABASE = immutableDatabaseName;
    const [
      { AppModule },
      { AuditModel, EmailOutboxModel, PasswordResetModel, RoleModel, UserModel },
      { ApplicationModel, KycDocumentModel, PartnerModel, PartnerUserModel, TerritoryModel },
      { PaymentService },
      { PlanModel },
      { PlanIdEntitlementModel },
      { PlanIdAllocationRepository },
    ] = await Promise.all([
      import('../src/app.module'),
      import('../src/modules/identity/models'),
      import('../src/modules/partners/models'),
      import('../src/modules/billing/payment.service'),
      import('../src/modules/billing/models'),
      import('../src/modules/billing/plan-id-allocation.models'),
      import('../src/modules/billing/plan-id-allocation.repository'),
    ]);
    parsedUri.pathname = `/${databaseName}`;

    assert.match(databaseName, /^crm_test_/);
    const fixture = makePartnerFixture();
    assert.equal(fixture.path[0], fixture._id);
    assert.match(fixture.email, /@example\.test$/);

    let app: Awaited<ReturnType<typeof NestFactory.create>> | undefined;
    try {
      // Keep the application configuration and the test connection on the same
      // throwaway database. Without this, modules that read MONGODB_URI during
      // setup can point at the local default while this test connects elsewhere.
      process.env.MONGODB_URI = parsedUri.toString();
      // The KYC endpoint exercised below reads this runtime setting directly;
      // provide test-only key material instead of relying on a developer env.
      process.env.FIELD_ENCRYPTION_KEY ??= 'a'.repeat(64);
      await mongoose.connect(parsedUri.toString());
      assert.equal(mongoose.connection.readyState, 1);
      await Promise.all([InvoiceModel.init(), PaymentModel.init(), PlanIdEntitlementModel.init()]);
      app = await NestFactory.create(AppModule, { logger: false });
      const integrationIp = `198.51.100.${Math.floor(Math.random() * 254) + 1}`;
      app.use((request: ExpressRequest, _response: ExpressResponse, next: NextFunction) => {
        Object.defineProperty(request, 'ip', { value: integrationIp, configurable: true });
        next();
      });
      app.use(requestIdMiddleware);
      app.setGlobalPrefix('api');
      app.useGlobalFilters(new HttpExceptionFilter());
      await app.init();
      // Wait for the actual Mongo connection event instead of relying on a
      // timing assumption between Nest initialization and readiness probing.
      await mongoose.connection.asPromise();
      assert.equal(mongoose.connection.readyState, 1);
      const database = mongoose.connection.db;
      assert.ok(database, 'Mongo connection database handle is required');
      await database.command({ ping: 1 });
      const healthy = await waitForHealthy(app);
      assert.equal(healthy.status, 200);
      assert.deepEqual(healthy.body, { status: 'ok' });
      assert.match(String(healthy.headers['x-request-id']), /^[0-9a-f-]{36}$/i);
      await request(app.getHttpServer()).get('/api/v1/billing/plan-id-entitlements').expect(401);

      await TerritoryModel.create({
        key: `test-${randomUUID()}`,
        name: 'Integration territory',
        state: 'Delhi',
        pinPrefixes: ['11'],
        exclusive: false,
        active: true,
      });
      const available = await request(app.getHttpServer())
        .get('/api/v1/public/territories/availability?state=Delhi&pin=110001')
        .expect(200);
      assert.equal(available.body.available, true);

      const applicationEmail = `application-${randomUUID()}@example.test`;
      const applicationPlan = await PlanModel.create({
        key: `application-${randomUUID()}`,
        name: 'Integration approval plan',
        tier: 'master_distributor',
        priceMinPaise: 80_000,
        priceMaxPaise: 120_000,
        idQuota: 0,
        gstRateBp: 1_800,
        features: {},
        active: true,
      });
      const applicationCsrf = await request(app.getHttpServer())
        .get('/api/v1/auth/csrf')
        .expect(200);
      const applicationCookies = cookiePair(applicationCsrf.headers['set-cookie'], 'csrf_token');
      const submittedApplication = await request(app.getHttpServer())
        .post('/api/v1/public/applications')
        .set('Cookie', applicationCookies)
        .set('X-CSRF-Token', applicationCsrf.body.csrfToken as string)
        .send({
          applicantName: 'Integration Applicant',
          email: applicationEmail,
          mobile: '+919876543210',
          businessName: 'Integration Services',
          legalType: 'Sole proprietorship',
          city: 'New Delhi',
          state: 'Delhi',
          pin: '110001',
          requestedTier: 'master_distributor',
        })
        .expect(201);
      assert.equal(submittedApplication.body.verificationRequired, true);
      const applicantPdf = Buffer.from('%PDF-1.7\napplicant private kyc\n%%EOF');
      const applicationUploadCsrf = await request(app.getHttpServer())
        .get('/api/v1/auth/csrf')
        .expect(200);
      const uploadedApplicationKyc = await request(app.getHttpServer())
        .post(`/api/v1/files/kyc/applications/${submittedApplication.body.applicationId as string}`)
        .set('Cookie', cookiePair(applicationUploadCsrf.headers['set-cookie'], 'csrf_token'))
        .set('X-CSRF-Token', applicationUploadCsrf.body.csrfToken as string)
        .field('uploadToken', submittedApplication.body.uploadToken as string)
        .field('docType', 'identity_proof')
        .attach('file', applicantPdf, {
          filename: 'applicant.pdf',
          contentType: 'application/pdf',
        });
      assert.equal(uploadedApplicationKyc.status, 201, JSON.stringify(uploadedApplicationKyc.body));
      assert.equal(uploadedApplicationKyc.body.ownerType, 'application');
      const verificationEmail = await EmailOutboxModel.findOne({
        to: applicationEmail,
        template: 'application_verify',
      }).lean();
      assert.ok(verificationEmail);
      const emailVariables =
        verificationEmail.variables instanceof Map
          ? Object.fromEntries(verificationEmail.variables)
          : verificationEmail.variables;
      const verificationToken = new URL(emailVariables.verificationUrl).searchParams.get('token');
      assert.ok(verificationToken);
      await request(app.getHttpServer())
        .get(
          `/api/v1/public/applications/verify-email?token=${encodeURIComponent(verificationToken)}`,
        )
        .expect(200, { verified: true });
      assert.equal(
        (await ApplicationModel.findOne({ email: applicationEmail }).lean())?.status,
        'submitted',
      );

      const retailer = await RoleModel.findOne({ key: 'retailer', kind: 'partner' });
      const superAdmin = await RoleModel.findOne({ key: 'super_admin', kind: 'admin' });
      assert.ok(retailer && superAdmin);
      const admin = await UserModel.create({
        email: `admin-${randomUUID()}@example.test`,
        name: 'Test Administrator',
        passwordHash: await hashPassword('M1-integration-admin-password'),
        kind: 'admin',
        roleIds: [superAdmin._id],
        status: 'active',
        totpEnabled: false,
        failedLogins: 0,
      });
      const csrf = await request(app.getHttpServer()).get('/api/v1/auth/csrf').expect(200);
      const csrfCookie = cookiePair(csrf.headers['set-cookie'], 'csrf_token');
      const adminLogin = await request(app.getHttpServer())
        .post('/api/v1/auth/admin/login')
        .set('Cookie', csrfCookie)
        .set('X-CSRF-Token', csrf.body.csrfToken as string)
        .send({ email: admin.email, password: 'M1-integration-admin-password' })
        .expect(201);
      assert.equal(adminLogin.body.requiresTotpSetup, true);
      const preAuthCookies = combineCookies(adminLogin.headers['set-cookie'], [
        'admin_pre_auth',
        'csrf_token',
      ]);
      const pendingCsrf = adminLogin.body.csrfToken as string;
      const setup = await request(app.getHttpServer())
        .post('/api/v1/auth/2fa/setup')
        .set('Cookie', preAuthCookies)
        .set('X-CSRF-Token', pendingCsrf)
        .send({})
        .expect(201);
      const adminCode = authenticator.generate(setup.body.secret as string);
      const verified = await request(app.getHttpServer())
        .post('/api/v1/auth/2fa/verify')
        .set('Cookie', preAuthCookies)
        .set('X-CSRF-Token', pendingCsrf)
        .send({ code: adminCode })
        .expect(201);
      assert.equal((verified.body.recoveryCodes as string[]).length, 10);
      const adminCookies = combineCookies(verified.headers['set-cookie'], [
        'admin_session',
        'csrf_token',
      ]);
      const adminCsrf = verified.body.csrfToken as string;
      const me = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Cookie', adminCookies)
        .expect(200);
      assert.equal(me.body.user.email, admin.email);

      const created = await request(app.getHttpServer())
        .post('/api/v1/admin/users')
        .set('Cookie', adminCookies)
        .set('X-CSRF-Token', adminCsrf)
        .send({
          email: `new-${randomUUID()}@example.test`,
          name: 'New Partner',
          password: 'M1-integration-user-password',
          kind: 'partner',
          roleIds: [String(retailer._id)],
        })
        .expect(201);
      assert.equal(created.body.kind, 'partner');
      assert.equal('passwordHash' in created.body, false);
      const audit = await request(app.getHttpServer())
        .get(`/api/v1/admin/audit?actorUserId=${String(admin._id)}&entity=users&action=create`)
        .set('Cookie', adminCookies)
        .expect(200);
      assert.equal(audit.body.total, 1);

      const applicationQueue = await request(app.getHttpServer())
        .get('/api/v1/admin/applications?status=submitted')
        .set('Cookie', adminCookies)
        .expect(200);
      const queuedApplication = applicationQueue.body.items.find(
        (item: { email: string }) => item.email === applicationEmail,
      );
      assert.ok(queuedApplication);
      const applicationApproval = await request(app.getHttpServer())
        .post(`/api/v1/admin/applications/${queuedApplication._id}/approve`)
        .set('Cookie', adminCookies)
        .set('X-CSRF-Token', adminCsrf)
        .send({ planId: String(applicationPlan._id), amountPaise: 100_000 })
        .expect(201);
      assert.equal(applicationApproval.body.status, 'pending_payment');
      const createdPartner = await PartnerModel.findOne({ email: applicationEmail }).lean();
      assert.ok(createdPartner);
      assert.equal(createdPartner.tier, 'master_distributor');
      assert.deepEqual(createdPartner.path.map(String), [String(createdPartner._id)]);
      assert.ok(await PartnerUserModel.exists({ partnerId: createdPartner._id, role: 'owner' }));
      const approvalInvoice = await InvoiceModel.findOne({
        applicationId: queuedApplication._id,
      }).lean();
      assert.ok(approvalInvoice);
      assert.equal(String(approvalInvoice.partnerId), String(createdPartner._id));
      assert.equal(String(approvalInvoice.planId), String(applicationPlan._id));
      assert.equal(approvalInvoice.kind, 'plan');
      assert.equal(approvalInvoice.status, 'draft');
      assert.equal(approvalInvoice.subtotalPaise, 100_000);
      assert.equal(approvalInvoice.taxPaise, 18_000);
      assert.equal(approvalInvoice.totalPaise, 118_000);
      assert.equal(approvalInvoice.issuedAt, undefined);
      const idEntitlementBeforePayment = await PlanIdEntitlementModel.findOne({
        invoiceId: approvalInvoice._id,
      }).lean();
      assert.equal(idEntitlementBeforePayment?.quotaSnapshot, 0);
      assert.equal(idEntitlementBeforePayment?.status, 'awaiting_payment');
      await request(app.getHttpServer())
        .post(`/api/v1/admin/applications/${queuedApplication._id}/approve`)
        .set('Cookie', adminCookies)
        .set('X-CSRF-Token', adminCsrf)
        .send({ planId: String(applicationPlan._id), amountPaise: 100_000 })
        .expect(409);
      assert.equal(await InvoiceModel.countDocuments({ applicationId: queuedApplication._id }), 1);
      const invalidApplication = await ApplicationModel.create({
        applicantName: 'Out of band applicant',
        email: `out-of-band-${randomUUID()}@example.test`,
        mobile: '+919876543212',
        businessName: 'Out of band business',
        legalType: 'Sole proprietorship',
        city: 'New Delhi',
        state: 'Delhi',
        pin: '110001',
        requestedTier: 'master_distributor',
        emailVerificationTokenHash: randomUUID(),
        emailVerificationExpiresAt: new Date(Date.now() + 60_000),
        emailVerifiedAt: new Date(),
        status: 'submitted',
      });
      await request(app.getHttpServer())
        .post(`/api/v1/admin/applications/${invalidApplication._id}/approve`)
        .set('Cookie', adminCookies)
        .set('X-CSRF-Token', adminCsrf)
        .send({ planId: String(applicationPlan._id), amountPaise: 79_999 })
        .expect(400);
      assert.equal(await PartnerModel.countDocuments({ applicationId: invalidApplication._id }), 0);
      assert.equal(await UserModel.countDocuments({ email: invalidApplication.email }), 0);
      assert.equal(await InvoiceModel.countDocuments({ applicationId: invalidApplication._id }), 0);

      await request(app.getHttpServer())
        .put('/api/v1/admin/billing/payment-instructions')
        .set('Cookie', adminCookies)
        .set('X-CSRF-Token', adminCsrf)
        .send({
          beneficiaryName: 'Service Network Finance',
          bankName: 'Integration Bank',
          accountNumber: '123456789012',
          ifscCode: 'TEST0001234',
          upiVpa: 'finance@example.test',
        })
        .expect(200);

      const billingActor: Actor = {
        userId: String(admin._id),
        kind: 'admin',
        roleKeys: ['super_admin'],
        permissions: new Set(superAdmin.permissions),
      };
      const invoiceNumbers = app.get(InvoiceNumberService);
      const issueApplicationInvoice = await request(app.getHttpServer())
        .post(`/api/v1/admin/billing/invoices/${String(approvalInvoice._id)}/issue`)
        .set('Cookie', adminCookies)
        .set('X-CSRF-Token', adminCsrf)
        .expect(201);
      assert.match(issueApplicationInvoice.body.number, /^\d{4}-\d{2}\/\d{6}$/);
      const issuedPlanInvoice = await InvoiceModel.findById(approvalInvoice._id).lean();
      assert.equal(issuedPlanInvoice?.status, 'issued');
      assert.equal(issuedPlanInvoice?.number, issueApplicationInvoice.body.number);
      assert.equal(
        await EmailOutboxModel.countDocuments({
          template: 'plan_invoice_payment_instructions',
          to: applicationEmail,
        }),
        1,
      );
      const planIdRepository = app.get(PlanIdAllocationRepository);
      const markEntitlement = planIdRepository.markAfterPlanPayment.bind(planIdRepository);
      planIdRepository.markAfterPlanPayment = async () => {
        throw new Error('M3-13 forced entitlement write failure');
      };
      try {
        await request(app.getHttpServer())
          .post(`/api/v1/admin/billing/invoices/${String(approvalInvoice._id)}/payments`)
          .set('Cookie', adminCookies)
          .set('X-CSRF-Token', adminCsrf)
          .send({
            amountPaise: 118_000,
            method: 'bank_transfer',
            reference: 'M3-13-ROLLBACK-001',
            paidAt: '2026-11-27T10:00:00.000Z',
          })
          .expect(500);
      } finally {
        planIdRepository.markAfterPlanPayment = markEntitlement;
      }
      assert.equal((await InvoiceModel.findById(approvalInvoice._id).lean())?.status, 'issued');
      assert.equal(
        (await PartnerModel.findById(createdPartner._id).lean())?.status,
        'pending_payment',
      );
      assert.equal(await PaymentModel.countDocuments({ referenceKey: 'M3-13-ROLLBACK-001' }), 0);
      assert.equal(
        (await PlanIdEntitlementModel.findOne({ invoiceId: approvalInvoice._id }).lean())?.status,
        'awaiting_payment',
      );

      const recordedPayment = await request(app.getHttpServer())
        .post(`/api/v1/admin/billing/invoices/${String(approvalInvoice._id)}/payments`)
        .set('Cookie', adminCookies)
        .set('X-CSRF-Token', adminCsrf)
        .send({
          amountPaise: 118_000,
          method: 'bank_transfer',
          reference: '  M3-02-UTR-001  ',
          paidAt: '2026-11-27T10:00:00.000Z',
          proofFileKey: 'private/billing-proof/integration-001.pdf',
        })
        .expect(201);
      assert.equal(recordedPayment.body.amountPaise, 118_000);
      assert.equal('referenceKey' in recordedPayment.body, false);
      assert.equal((await InvoiceModel.findById(approvalInvoice._id).lean())?.status, 'paid');
      assert.equal((await PartnerModel.findById(createdPartner._id).lean())?.status, 'active');
      const idEntitlementAfterPayment = await PlanIdEntitlementModel.findOne({
        invoiceId: approvalInvoice._id,
      }).lean();
      assert.equal(idEntitlementAfterPayment?.quotaSnapshot, 0);
      assert.equal(idEntitlementAfterPayment?.status, 'policy_required');
      const entitlementAudit = await AuditModel.findOne({
        action: 'plan_ids.policy_status_updated',
        entityId: String(idEntitlementAfterPayment?._id),
      }).lean();
      assert.deepEqual(entitlementAudit?.before, { status: 'awaiting_payment' });
      assert.equal(
        await AuditModel.countDocuments({
          action: 'plan_ids.policy_status_updated',
          entity: 'plan_id_entitlements',
        }),
        1,
      );
      assert.equal(
        await EmailOutboxModel.countDocuments({
          template: 'partner_welcome',
          to: applicationEmail,
        }),
        1,
      );
      assert.equal(
        await AuditModel.countDocuments({ entity: 'payments', entityId: recordedPayment.body._id }),
        1,
      );

      const unpaidInvoice = await invoiceNumbers.issueInvoice(billingActor, {
        kind: 'plan',
        partnerId: String(createdPartner._id),
        subtotalPaise: 50_000,
        taxPaise: 9_000,
        totalPaise: 59_000,
        lines: [
          {
            description: 'Second integration plan',
            quantity: 1,
            unitPaise: 50_000,
            gstRateBp: 1_800,
          },
        ],
      });
      await request(app.getHttpServer())
        .post(`/api/v1/admin/billing/invoices/${String(unpaidInvoice._id)}/payments`)
        .set('Cookie', adminCookies)
        .set('X-CSRF-Token', adminCsrf)
        .send({
          amountPaise: 58_999,
          method: 'bank_transfer',
          reference: 'M3-02-WRONG-AMOUNT',
          paidAt: '2026-11-27T10:00:00.000Z',
        })
        .expect(400);
      assert.equal((await InvoiceModel.findById(unpaidInvoice._id).lean())?.status, 'issued');

      await request(app.getHttpServer())
        .post(`/api/v1/admin/billing/invoices/${String(unpaidInvoice._id)}/payments`)
        .set('Cookie', adminCookies)
        .set('X-CSRF-Token', adminCsrf)
        .send({
          amountPaise: 59_000,
          method: 'upi',
          reference: 'm3-02-utr-001',
          paidAt: '2026-11-27T10:00:00.000Z',
        })
        .expect(409);
      assert.equal((await InvoiceModel.findById(unpaidInvoice._id).lean())?.status, 'issued');

      const concurrentInvoices = await Promise.all(
        [1, 2].map((index) =>
          invoiceNumbers.issueInvoice(billingActor, {
            kind: 'plan',
            partnerId: String(createdPartner._id),
            subtotalPaise: 10_000,
            taxPaise: 1_800,
            totalPaise: 11_800,
            lines: [
              {
                description: `Concurrent plan ${index}`,
                quantity: 1,
                unitPaise: 10_000,
                gstRateBp: 1_800,
              },
            ],
          }),
        ),
      );
      const concurrentPaymentResults = await Promise.allSettled(
        concurrentInvoices.map((invoice, index) =>
          request(app!.getHttpServer())
            .post(`/api/v1/admin/billing/invoices/${String(invoice._id)}/payments`)
            .set('Cookie', adminCookies)
            .set('X-CSRF-Token', adminCsrf)
            .send({
              amountPaise: 11_800,
              method: index === 0 ? 'bank_transfer' : 'upi',
              reference: ' M3-02-CONCURRENT-UTR ',
              paidAt: '2026-11-27T10:00:00.000Z',
            })
            .expect(201),
        ),
      );
      assert.equal(
        concurrentPaymentResults.filter((result) => result.status === 'fulfilled').length,
        1,
      );
      assert.equal(
        concurrentPaymentResults.filter((result) => result.status === 'rejected').length,
        1,
      );
      assert.equal(await PaymentModel.countDocuments({ referenceKey: 'M3-02-CONCURRENT-UTR' }), 1);
      const concurrentStatuses = await Promise.all(
        concurrentInvoices.map(
          async (invoice) => (await InvoiceModel.findById(invoice._id).lean())?.status,
        ),
      );
      assert.deepEqual(concurrentStatuses.sort(), ['issued', 'paid']);
      const invoicePaymentHistory = await request(app.getHttpServer())
        .get(`/api/v1/billing/payments?invoiceId=${String(approvalInvoice._id)}`)
        .set('Cookie', adminCookies)
        .expect(200);
      assert.equal(invoicePaymentHistory.body.length, 1);

      const inviteEmail = await EmailOutboxModel.findOne({
        to: applicationEmail,
        template: 'password_reset',
      }).lean();
      assert.ok(inviteEmail);
      const inviteVariables =
        inviteEmail.variables instanceof Map
          ? Object.fromEntries(inviteEmail.variables)
          : inviteEmail.variables;
      const inviteToken = new URL(inviteVariables.resetUrl).searchParams.get('token');
      assert.ok(inviteToken);
      assert.ok(
        await PasswordResetModel.exists({
          userId: createdPartner.ownerUserId,
          usedAt: { $exists: false },
        }),
      );
      const partnerResetCsrf = await request(app.getHttpServer())
        .get('/api/v1/auth/csrf')
        .expect(200);
      await request(app.getHttpServer())
        .post('/api/v1/auth/password/reset')
        .set('Cookie', cookiePair(partnerResetCsrf.headers['set-cookie'], 'csrf_token'))
        .set('X-CSRF-Token', partnerResetCsrf.body.csrfToken as string)
        .send({ token: inviteToken, password: 'M2-integration-invited-partner-password' })
        .expect(201, { status: 'password_updated' });
      const invitedPartnerCsrf = await request(app.getHttpServer())
        .get('/api/v1/auth/csrf')
        .expect(200);
      const invitedPartnerLogin = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .set('Cookie', cookiePair(invitedPartnerCsrf.headers['set-cookie'], 'csrf_token'))
        .set('X-CSRF-Token', invitedPartnerCsrf.body.csrfToken as string)
        .send({ email: applicationEmail, password: 'M2-integration-invited-partner-password' })
        .expect(201);
      const invitedPartnerCookies = combineCookies(invitedPartnerLogin.headers['set-cookie'], [
        'partner_session',
        'csrf_token',
      ]);
      const invitedPartnerProfile = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Cookie', invitedPartnerCookies)
        .expect(200);
      assert.equal(invitedPartnerProfile.body.user.partner.status, 'active');
      await PlanIdEntitlementModel.create({
        partnerId: new mongoose.Types.ObjectId(),
        applicationId: new mongoose.Types.ObjectId(),
        invoiceId: new mongoose.Types.ObjectId(),
        planId: new mongoose.Types.ObjectId(),
        quotaSnapshot: 6,
        status: 'policy_required',
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      const scopedPartnerPlanIds = await request(app.getHttpServer())
        .get('/api/v1/billing/plan-id-entitlements')
        .set('Cookie', invitedPartnerCookies)
        .expect(200);
      assert.equal(scopedPartnerPlanIds.body.items.length, 1);
      assert.equal(scopedPartnerPlanIds.body.items[0].status, 'policy_required');
      assert.equal(scopedPartnerPlanIds.body.items[0].quotaSnapshot, 0);
      assert.equal('partnerId' in scopedPartnerPlanIds.body.items[0], false);
      assert.equal('invoiceId' in scopedPartnerPlanIds.body.items[0], false);
      assert.equal('planId' in scopedPartnerPlanIds.body.items[0], false);
      await request(app.getHttpServer())
        .get('/api/v1/billing/plan-id-entitlements')
        .set('Cookie', adminCookies)
        .expect(403);
      const encryptionKey = process.env.FIELD_ENCRYPTION_KEY ?? 'integration-test-field-key';
      const sensitiveFields = {
        pan: 'ABCDE1234F',
        gstin: '07ABCDE1234F1Z5',
        address: '42 Example Road, New Delhi',
        bankAccount: '123456789012',
        bankIfsc: 'HDFC0001234',
      };
      const encryptedResponse = await request(app.getHttpServer())
        .patch(`/api/v1/admin/partners/${String(createdPartner._id)}/kyc-fields`)
        .set('Cookie', adminCookies)
        .set('X-CSRF-Token', adminCsrf)
        .send(sensitiveFields)
        .expect(200);
      assert.equal(encryptedResponse.body.masked.pan.endsWith('234F'), true);
      const encryptedPartner = await PartnerModel.findById(createdPartner._id).lean();
      assert.ok(encryptedPartner?.panEnc && !encryptedPartner.panEnc.includes(sensitiveFields.pan));
      assert.equal(decryptField(encryptedPartner.panEnc, encryptionKey), sensitiveFields.pan);
      assert.equal(decryptField(encryptedPartner.gstinEnc!, encryptionKey), sensitiveFields.gstin);
      assert.equal(
        decryptField(encryptedPartner.addressEnc!, encryptionKey),
        sensitiveFields.address,
      );
      assert.equal(
        decryptField(encryptedPartner.bankAccountEnc!, encryptionKey),
        sensitiveFields.bankAccount,
      );
      assert.equal(
        decryptField(encryptedPartner.bankIfscEnc!, encryptionKey),
        sensitiveFields.bankIfsc,
      );
      await PartnerModel.updateOne({ _id: createdPartner._id }, { $set: { status: 'active' } });
      const childEmail = `child-${randomUUID()}@example.test`;
      const childApplication = await ApplicationModel.create({
        applicantName: 'Integration Distributor',
        email: childEmail,
        mobile: '+919876543211',
        businessName: 'Integration Distributor Business',
        legalType: 'Sole proprietorship',
        city: 'New Delhi',
        state: 'Delhi',
        pin: '110001',
        requestedTier: 'distributor',
        emailVerificationTokenHash: randomUUID(),
        emailVerificationExpiresAt: new Date(Date.now() + 60_000),
        emailVerifiedAt: new Date(),
        status: 'submitted',
      });
      const childPlan = await PlanModel.create({
        key: `application-${randomUUID()}`,
        name: 'Integration distributor plan',
        tier: 'distributor',
        priceMinPaise: 80_000,
        priceMaxPaise: 120_000,
        idQuota: null,
        gstRateBp: 1_800,
        features: {},
        active: true,
      });
      await request(app.getHttpServer())
        .post(`/api/v1/admin/applications/${String(childApplication._id)}/approve`)
        .set('Cookie', adminCookies)
        .set('X-CSRF-Token', adminCsrf)
        .send({})
        .expect(400);
      const childApproval = await request(app.getHttpServer())
        .post(`/api/v1/admin/applications/${String(childApplication._id)}/approve`)
        .set('Cookie', adminCookies)
        .set('X-CSRF-Token', adminCsrf)
        .send({
          parentId: String(createdPartner._id),
          planId: String(childPlan._id),
          amountPaise: 100_000,
        });
      assert.equal(childApproval.status, 201, JSON.stringify(childApproval.body));
      assert.equal(childApproval.body.status, 'pending_payment');
      const childPartner = await PartnerModel.findOne({ email: childEmail }).lean();
      assert.ok(childPartner);
      assert.equal(String(childPartner.parentId), String(createdPartner._id));
      assert.deepEqual(childPartner.path.map(String), [
        String(createdPartner._id),
        String(childPartner._id),
      ]);
      const partnerNetwork = await request(app.getHttpServer())
        .get('/api/v1/partner/network')
        .set('Cookie', invitedPartnerCookies)
        .expect(200);
      assert.equal(partnerNetwork.body.total, 1);
      assert.equal(partnerNetwork.body.items[0].id, String(childPartner._id));
      await request(app.getHttpServer())
        .put(`/api/v1/admin/partners/${String(createdPartner._id)}/status`)
        .set('Cookie', adminCookies)
        .set('X-CSRF-Token', adminCsrf)
        .send({ status: 'suspended' })
        .expect(200);
      await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Cookie', invitedPartnerCookies)
        .expect(401);
      await request(app.getHttpServer())
        .put(`/api/v1/admin/partners/${String(createdPartner._id)}/status`)
        .set('Cookie', adminCookies)
        .set('X-CSRF-Token', adminCsrf)
        .send({ status: 'active' })
        .expect(200);

      await request(app.getHttpServer())
        .post('/api/v1/auth/logout')
        .set('Cookie', adminCookies)
        .set('X-CSRF-Token', adminCsrf)
        .send({})
        .expect(201);
      await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Cookie', adminCookies)
        .expect(401);

      const partner = await UserModel.create({
        email: `partner-${randomUUID()}@example.test`,
        name: 'Test Partner',
        passwordHash: await hashPassword('M1-integration-partner-password'),
        kind: 'partner',
        roleIds: [retailer._id],
        status: 'active',
        totpEnabled: false,
        failedLogins: 0,
      });
      const partnerRecordId = new mongoose.Types.ObjectId();
      await PartnerModel.create({
        _id: partnerRecordId,
        code: `PAR-${partnerRecordId.toHexString().slice(-10).toUpperCase()}`,
        path: [partnerRecordId],
        tier: 'retailer',
        status: 'active',
        applicationId: new mongoose.Types.ObjectId(),
        ownerUserId: partner._id,
        businessName: 'Test Partner Business',
        legalType: 'Sole proprietorship',
        mobile: '+919876543212',
        email: partner.email,
        city: 'New Delhi',
        state: 'Delhi',
        pin: '110001',
      });
      await PartnerUserModel.create({
        partnerId: partnerRecordId,
        userId: partner._id,
        role: 'owner',
        staffPermissions: [],
        status: 'active',
      });
      const partnerCsrf = await request(app.getHttpServer()).get('/api/v1/auth/csrf').expect(200);
      const partnerLogin = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .set('Cookie', cookiePair(partnerCsrf.headers['set-cookie'], 'csrf_token'))
        .set('X-CSRF-Token', partnerCsrf.body.csrfToken as string)
        .send({ email: partner.email, password: 'M1-integration-partner-password' })
        .expect(201);
      const partnerCookies = combineCookies(partnerLogin.headers['set-cookie'], [
        'partner_session',
        'csrf_token',
      ]);
      await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Cookie', partnerCookies)
        .expect(200);
      const downlineRecordId = new mongoose.Types.ObjectId();
      await PartnerModel.create({
        _id: downlineRecordId,
        code: `PAR-${downlineRecordId.toHexString().slice(-10).toUpperCase()}`,
        parentId: partnerRecordId,
        path: [partnerRecordId, downlineRecordId],
        tier: 'retailer',
        status: 'active',
        applicationId: new mongoose.Types.ObjectId(),
        ownerUserId: new mongoose.Types.ObjectId(),
        businessName: 'Partner Downline Business',
        legalType: 'Sole proprietorship',
        mobile: '+919876543213',
        email: `downline-${randomUUID()}@example.test`,
        city: 'New Delhi',
        state: 'Delhi',
        pin: '110001',
      });
      const paymentService = app.get(PaymentService);
      const paymentAuditRequest = {
        ip: integrationIp,
        actor: { userId: String(admin._id) },
        header: () => undefined,
      } as unknown as ExpressRequest;
      const scopedInvoiceIds: string[] = [];
      for (const [partnerId, suffix] of [
        [partnerRecordId, 'OWN'],
        [downlineRecordId, 'DOWNLINE'],
        [createdPartner._id, 'OUTSIDE'],
      ] as const) {
        const invoice = await invoiceNumbers.issueInvoice(billingActor, {
          kind: 'plan',
          partnerId: String(partnerId),
          subtotalPaise: 20_000,
          taxPaise: 3_600,
          totalPaise: 23_600,
          lines: [
            {
              description: `Scoped plan ${suffix}`,
              quantity: 1,
              unitPaise: 20_000,
              gstRateBp: 1_800,
            },
          ],
        });
        scopedInvoiceIds.push(String(invoice._id));
        await paymentService.recordPlanInvoicePayment(
          billingActor,
          paymentAuditRequest,
          String(invoice._id),
          {
            amountPaise: 23_600,
            method: 'bank_transfer',
            reference: `M3-02-SCOPE-${suffix}`,
            paidAt: '2026-11-27T11:00:00.000Z',
          },
        );
      }
      const partnerInvoices = await request(app.getHttpServer())
        .get('/api/v1/billing/invoices')
        .set('Cookie', partnerCookies)
        .expect(200);
      assert.equal(partnerInvoices.body.length, 2);
      assert.deepEqual(
        partnerInvoices.body.map((invoice: { _id: string }) => invoice._id).sort(),
        scopedInvoiceIds.slice(0, 2).sort(),
      );
      const partnerPayments = await request(app.getHttpServer())
        .get('/api/v1/billing/payments')
        .set('Cookie', partnerCookies)
        .expect(200);
      assert.equal(partnerPayments.body.length, 2);
      assert.equal(
        partnerPayments.body.some(
          (payment: { partnerId: string }) => payment.partnerId === String(createdPartner._id),
        ),
        false,
      );

      const partnerUnpaidInvoice = await invoiceNumbers.issueInvoice(billingActor, {
        kind: 'plan',
        partnerId: String(partnerRecordId),
        subtotalPaise: 30_000,
        taxPaise: 5_400,
        totalPaise: 35_400,
        lines: [
          { description: 'Partner unpaid plan', quantity: 1, unitPaise: 30_000, gstRateBp: 1_800 },
        ],
      });
      await request(app.getHttpServer())
        .post(`/api/v1/admin/billing/invoices/${String(partnerUnpaidInvoice._id)}/payments`)
        .set('Cookie', partnerCookies)
        .set('X-CSRF-Token', 'partner-csrf')
        .send({
          amountPaise: 35_400,
          method: 'bank_transfer',
          reference: 'M3-02-PARTNER-FORBIDDEN',
          paidAt: '2026-11-27T11:00:00.000Z',
        })
        .expect(403);

      const repository = app.get(PartnersRepository);
      const scopedPartners = await repository
        .listPartners(
          {
            userId: String(partner._id),
            kind: 'partner',
            roleKeys: ['retailer'],
            permissions: new Set(['team.read']),
            partnerId: String(partnerRecordId),
            partnerPath: [String(partnerRecordId)],
          },
          {},
          'team.read',
        )
        .select('_id')
        .lean();
      assert.deepEqual(
        new Set(scopedPartners.map((row) => String(row._id))),
        new Set([String(partnerRecordId), String(downlineRecordId)]),
      );
      assert.equal(
        scopedPartners.some((row) => String(row._id) === String(createdPartner._id)),
        false,
      );
      const scopedPartnerNetwork = await request(app.getHttpServer())
        .get('/api/v1/partner/network')
        .set('Cookie', partnerCookies)
        .expect(200);
      assert.equal(
        scopedPartnerNetwork.body.items.some(
          (item: { id: string }) => item.id === String(createdPartner._id),
        ),
        false,
      );
      const pdf = Buffer.from('%PDF-1.7\nprivate kyc fixture\n%%EOF');
      const uploadedKyc = await request(app.getHttpServer())
        .post('/api/v1/files/kyc')
        .set('Cookie', partnerCookies)
        .set('X-CSRF-Token', partnerLogin.body.csrfToken as string)
        .field('ownerType', 'partner')
        .field('ownerId', String(partnerRecordId))
        .field('docType', 'pan_card')
        .attach('file', pdf, { filename: 'fixture.pdf', contentType: 'application/pdf' })
        .expect(201);
      assert.equal(uploadedKyc.body.contentType, 'application/pdf');
      assert.equal(uploadedKyc.body.sizeBytes, pdf.byteLength);
      await request(app.getHttpServer())
        .post('/api/v1/files/kyc')
        .set('Cookie', partnerCookies)
        .set('X-CSRF-Token', partnerLogin.body.csrfToken as string)
        .field('ownerType', 'partner')
        .field('ownerId', String(partnerRecordId))
        .field('docType', 'pan_card')
        .attach('file', Buffer.from('not a PDF'), {
          filename: 'spoof.pdf',
          contentType: 'application/pdf',
        })
        .expect(400);
      await request(app.getHttpServer())
        .post('/api/v1/files/kyc')
        .set('Cookie', partnerCookies)
        .set('X-CSRF-Token', partnerLogin.body.csrfToken as string)
        .field('ownerType', 'partner')
        .field('ownerId', String(partnerRecordId))
        .field('docType', 'pan_card')
        .attach('file', Buffer.alloc(10 * 1024 * 1024 + 1, 65), {
          filename: 'oversize.pdf',
          contentType: 'application/pdf',
        })
        .expect(413);
      const viewedKyc = await request(app.getHttpServer())
        .get(`/api/v1/files/kyc/${uploadedKyc.body.id as string}`)
        .set('Cookie', partnerCookies)
        .buffer(true)
        .parse((response, callback) => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk: Buffer) => chunks.push(chunk));
          response.on('end', () => callback(null, Buffer.concat(chunks)));
        })
        .expect(200);
      assert.deepEqual(viewedKyc.body, pdf);
      assert.equal(
        await AuditModel.countDocuments({
          action: 'kyc.document_viewed',
          entityId: uploadedKyc.body.id,
        }),
        1,
      );
      await PartnerModel.updateOne({ _id: partnerRecordId }, { $set: { status: 'suspended' } });
      await request(app.getHttpServer())
        .post('/api/v1/files/kyc')
        .set('Cookie', partnerCookies)
        .set('X-CSRF-Token', partnerLogin.body.csrfToken as string)
        .field('ownerType', 'partner')
        .field('ownerId', String(partnerRecordId))
        .field('docType', 'pan_card')
        .attach('file', pdf, { filename: 'suspended.pdf', contentType: 'application/pdf' })
        .expect(403);
      await PartnerModel.updateOne({ _id: partnerRecordId }, { $set: { status: 'active' } });
      const outsideDocument = await KycDocumentModel.create({
        ownerType: 'partner',
        ownerId: new mongoose.Types.ObjectId(),
        docType: 'pan_card',
        fileKey: 'kyc/private/outside-network.pdf',
        contentType: 'application/pdf',
        sizeBytes: pdf.byteLength,
        status: 'pending',
      });
      await request(app.getHttpServer())
        .get(`/api/v1/files/kyc/${String(outsideDocument._id)}`)
        .set('Cookie', partnerCookies)
        .expect(403);
      await request(app.getHttpServer())
        .post('/api/v1/files/kyc')
        .set('Cookie', partnerCookies)
        .set('X-CSRF-Token', partnerLogin.body.csrfToken as string)
        .field('ownerType', 'partner')
        .field('ownerId', String(createdPartner._id))
        .field('docType', 'pan_card')
        .attach('file', pdf, { filename: 'other.pdf', contentType: 'application/pdf' })
        .expect(403);
      await request(app.getHttpServer())
        .get('/api/v1/admin/users')
        .set('Cookie', partnerCookies)
        .expect(403);
      await request(app.getHttpServer())
        .get('/api/v1/admin/partners')
        .set('Cookie', partnerCookies)
        .expect(403);

      const forgotCsrf = await request(app.getHttpServer()).get('/api/v1/auth/csrf').expect(200);
      await request(app.getHttpServer())
        .post('/api/v1/auth/password/forgot')
        .set('Cookie', cookiePair(forgotCsrf.headers['set-cookie'], 'csrf_token'))
        .set('X-CSRF-Token', forgotCsrf.body.csrfToken as string)
        .send({ email: partner.email })
        .expect(201, { accepted: true });
      const resetEmail = await EmailOutboxModel.findOne({
        to: partner.email,
        template: 'password_reset',
      });
      assert.ok(resetEmail);
      const variables: unknown = resetEmail.variables;
      const resetUrl =
        variables instanceof Map
          ? (variables.get('resetUrl') as string | undefined)
          : (variables as Record<string, string>).resetUrl;
      assert.ok(resetUrl);
      const resetToken = new URL(resetUrl).searchParams.get('token');
      assert.ok(resetToken);
      const resetCsrf = await request(app.getHttpServer()).get('/api/v1/auth/csrf').expect(200);
      await request(app.getHttpServer())
        .post('/api/v1/auth/password/reset')
        .set('Cookie', cookiePair(resetCsrf.headers['set-cookie'], 'csrf_token'))
        .set('X-CSRF-Token', resetCsrf.body.csrfToken as string)
        .send({ token: resetToken, password: 'M1-integration-reset-password' })
        .expect(201, { status: 'password_updated' });
      await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Cookie', partnerCookies)
        .expect(401);

      const reLoginCsrf = await request(app.getHttpServer()).get('/api/v1/auth/csrf').expect(200);
      const reLogin = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .set('Cookie', cookiePair(reLoginCsrf.headers['set-cookie'], 'csrf_token'))
        .set('X-CSRF-Token', reLoginCsrf.body.csrfToken as string)
        .send({ email: partner.email, password: 'M1-integration-reset-password' })
        .expect(201);
      const resetSessionCookies = combineCookies(reLogin.headers['set-cookie'], [
        'partner_session',
        'csrf_token',
      ]);
      await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Cookie', resetSessionCookies)
        .expect(200);
      await request(app.getHttpServer())
        .post('/api/v1/auth/password/change')
        .set('Cookie', resetSessionCookies)
        .set('X-CSRF-Token', reLogin.body.csrfToken as string)
        .send({
          currentPassword: 'M1-integration-reset-password',
          newPassword: 'M1-integration-changed-password',
        })
        .expect(201, { status: 'password_updated' });
      await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Cookie', resetSessionCookies)
        .expect(401);
      const changedPasswordCsrf = await request(app.getHttpServer())
        .get('/api/v1/auth/csrf')
        .expect(200);
      const changedPasswordLogin = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .set('Cookie', cookiePair(changedPasswordCsrf.headers['set-cookie'], 'csrf_token'))
        .set('X-CSRF-Token', changedPasswordCsrf.body.csrfToken as string)
        .send({ email: partner.email, password: 'M1-integration-changed-password' })
        .expect(201);
      const changedPasswordCookies = combineCookies(changedPasswordLogin.headers['set-cookie'], [
        'partner_session',
        'csrf_token',
      ]);
      const factorSetup = await request(app.getHttpServer())
        .post('/api/v1/auth/2fa/setup')
        .set('Cookie', changedPasswordCookies)
        .set('X-CSRF-Token', changedPasswordLogin.body.csrfToken as string)
        .send({})
        .expect(201);
      const partnerCode = authenticator.generate(factorSetup.body.secret as string);
      const factorEnabled = await request(app.getHttpServer())
        .post('/api/v1/auth/2fa/verify')
        .set('Cookie', changedPasswordCookies)
        .set('X-CSRF-Token', changedPasswordLogin.body.csrfToken as string)
        .send({ code: partnerCode })
        .expect(201);
      assert.equal((factorEnabled.body.recoveryCodes as string[]).length, 10);
      await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Cookie', changedPasswordCookies)
        .expect(401);
      const factorSessionCookies = combineCookies(factorEnabled.headers['set-cookie'], [
        'partner_session',
        'csrf_token',
      ]);
      const partnerProfile = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Cookie', factorSessionCookies)
        .expect(200);
      assert.equal(partnerProfile.body.user.totpEnabled, true);
      assert.ok(Array.isArray(partnerProfile.body.user.permissions));
      await request(app.getHttpServer())
        .post('/api/v1/auth/logout')
        .set('Cookie', factorSessionCookies)
        .set('X-CSRF-Token', factorEnabled.body.csrfToken as string)
        .send({})
        .expect(201);

      const totpLoginCsrf = await request(app.getHttpServer()).get('/api/v1/auth/csrf').expect(200);
      const totpLogin = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .set('Cookie', cookiePair(totpLoginCsrf.headers['set-cookie'], 'csrf_token'))
        .set('X-CSRF-Token', totpLoginCsrf.body.csrfToken as string)
        .send({ email: partner.email, password: 'M1-integration-changed-password' })
        .expect(201);
      assert.equal(totpLogin.body.requiresTotp, true);
      const totpPreAuthCookies = combineCookies(totpLogin.headers['set-cookie'], [
        'partner_pre_auth',
        'csrf_token',
      ]);
      const totpVerified = await request(app.getHttpServer())
        .post('/api/v1/auth/2fa/verify')
        .set('Cookie', totpPreAuthCookies)
        .set('X-CSRF-Token', totpLogin.body.csrfToken as string)
        .send({ code: authenticator.generate(factorSetup.body.secret as string) })
        .expect(201);
      const totpSessionCookies = combineCookies(totpVerified.headers['set-cookie'], [
        'partner_session',
        'csrf_token',
      ]);
      const recoveryCode = (factorEnabled.body.recoveryCodes as string[])[0];
      await request(app.getHttpServer())
        .post('/api/v1/auth/2fa/disable')
        .set('Cookie', totpSessionCookies)
        .set('X-CSRF-Token', totpVerified.body.csrfToken as string)
        .send({ currentPassword: 'M1-integration-changed-password', code: recoveryCode })
        .expect(201, { status: 'two_factor_disabled' });
      await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Cookie', totpSessionCookies)
        .expect(401);
      const noFactorLoginCsrf = await request(app.getHttpServer())
        .get('/api/v1/auth/csrf')
        .expect(200);
      const noFactorLogin = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .set('Cookie', cookiePair(noFactorLoginCsrf.headers['set-cookie'], 'csrf_token'))
        .set('X-CSRF-Token', noFactorLoginCsrf.body.csrfToken as string)
        .send({ email: partner.email, password: 'M1-integration-changed-password' })
        .expect(201);
      assert.equal(noFactorLogin.body.status, 'authenticated');
      const noFactorCookies = combineCookies(noFactorLogin.headers['set-cookie'], [
        'partner_session',
        'csrf_token',
      ]);
      await request(app.getHttpServer())
        .post('/api/v1/auth/logout')
        .set('Cookie', noFactorCookies)
        .set('X-CSRF-Token', noFactorLogin.body.csrfToken as string)
        .send({})
        .expect(201);

      const lockoutUser = await UserModel.create({
        email: `lockout-${randomUUID()}@example.test`,
        name: 'Lockout Test',
        passwordHash: await hashPassword('M1-integration-lockout-password'),
        kind: 'partner',
        roleIds: [retailer._id],
        status: 'active',
        totpEnabled: false,
        failedLogins: 0,
      });
      const maximumAttempts = Number(process.env.LOGIN_MAX_ATTEMPTS ?? 5);
      for (let attempt = 0; attempt < maximumAttempts; attempt += 1) {
        const attemptCsrf = await request(app.getHttpServer()).get('/api/v1/auth/csrf').expect(200);
        await request(app.getHttpServer())
          .post('/api/v1/auth/login')
          .set('Cookie', cookiePair(attemptCsrf.headers['set-cookie'], 'csrf_token'))
          .set('X-CSRF-Token', attemptCsrf.body.csrfToken as string)
          .send({ email: lockoutUser.email, password: 'incorrect-password' })
          .expect(401);
      }
      const lockedUser = await UserModel.findById(lockoutUser._id).select(
        'failedLogins lockedUntil',
      );
      assert.ok((lockedUser?.failedLogins ?? 0) >= maximumAttempts);
      assert.ok(lockedUser?.lockedUntil && lockedUser.lockedUntil > new Date());
      const lockedCsrf = await request(app.getHttpServer()).get('/api/v1/auth/csrf').expect(200);
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .set('Cookie', cookiePair(lockedCsrf.headers['set-cookie'], 'csrf_token'))
        .set('X-CSRF-Token', lockedCsrf.body.csrfToken as string)
        .send({ email: lockoutUser.email, password: 'M1-integration-lockout-password' })
        .expect(401);

      const scopedRecords = mongoose.connection.collection('partner_scope_test_records');
      const parentId = `parent-${randomUUID()}`;
      const partnerId = `partner-${randomUUID()}`;
      const downlineId = `partner-${randomUUID()}`;
      const otherPartnerId = `partner-${randomUUID()}`;
      await scopedRecords.insertMany([
        { partnerId: parentId, label: 'parent' },
        { partnerId, label: 'self' },
        { partnerId: downlineId, label: 'downline' },
        { partnerId: otherPartnerId, label: 'other-partner' },
      ]);
      const scopedActor = {
        userId: String(partner._id),
        kind: 'partner' as const,
        roleKeys: ['retailer'],
        permissions: new Set<string>(),
        partnerPath: [parentId, partnerId, downlineId],
      };
      const visibleRecords = await scopedRecords
        .find(scopeToActor(scopedActor, {}, 'partnerId'))
        .sort({ label: 1 })
        .toArray();
      assert.deepEqual(
        visibleRecords.map((record) => record.label),
        ['downline', 'parent', 'self'],
      );

      const previousLoginLimit = process.env.LOGIN_RATE_LIMIT_ACCOUNT_MAX_REQUESTS;
      process.env.LOGIN_RATE_LIMIT_ACCOUNT_MAX_REQUESTS = '2';
      try {
        const limitedEmail = `limited-${randomUUID()}@example.test`;
        for (let attempt = 0; attempt < 2; attempt += 1) {
          const limitedCsrf = await request(app.getHttpServer())
            .get('/api/v1/auth/csrf')
            .expect(200);
          await request(app.getHttpServer())
            .post('/api/v1/auth/login')
            .set('Cookie', cookiePair(limitedCsrf.headers['set-cookie'], 'csrf_token'))
            .set('X-CSRF-Token', limitedCsrf.body.csrfToken as string)
            .send({ email: limitedEmail, password: 'invalid-password' })
            .expect(401);
        }
        const blockedCsrf = await request(app.getHttpServer()).get('/api/v1/auth/csrf').expect(200);
        await request(app.getHttpServer())
          .post('/api/v1/auth/login')
          .set('Cookie', cookiePair(blockedCsrf.headers['set-cookie'], 'csrf_token'))
          .set('X-CSRF-Token', blockedCsrf.body.csrfToken as string)
          .send({ email: limitedEmail, password: 'invalid-password' })
          .expect(429);
      } finally {
        if (previousLoginLimit === undefined)
          delete process.env.LOGIN_RATE_LIMIT_ACCOUNT_MAX_REQUESTS;
        else process.env.LOGIN_RATE_LIMIT_ACCOUNT_MAX_REQUESTS = previousLoginLimit;
      }

      const previousResetLimit = process.env.PASSWORD_RESET_RATE_LIMIT_ACCOUNT_MAX_REQUESTS;
      process.env.PASSWORD_RESET_RATE_LIMIT_ACCOUNT_MAX_REQUESTS = '2';
      try {
        const resetThrottleEmail = `reset-limit-${randomUUID()}@example.test`;
        for (let attempt = 0; attempt < 2; attempt += 1) {
          const limitedResetCsrf = await request(app.getHttpServer())
            .get('/api/v1/auth/csrf')
            .expect(200);
          await request(app.getHttpServer())
            .post('/api/v1/auth/password/forgot')
            .set('Cookie', cookiePair(limitedResetCsrf.headers['set-cookie'], 'csrf_token'))
            .set('X-CSRF-Token', limitedResetCsrf.body.csrfToken as string)
            .send({ email: resetThrottleEmail })
            .expect(201, { accepted: true });
        }
        const blockedResetCsrf = await request(app.getHttpServer())
          .get('/api/v1/auth/csrf')
          .expect(200);
        await request(app.getHttpServer())
          .post('/api/v1/auth/password/forgot')
          .set('Cookie', cookiePair(blockedResetCsrf.headers['set-cookie'], 'csrf_token'))
          .set('X-CSRF-Token', blockedResetCsrf.body.csrfToken as string)
          .send({ email: resetThrottleEmail })
          .expect(429);
      } finally {
        if (previousResetLimit === undefined)
          delete process.env.PASSWORD_RESET_RATE_LIMIT_ACCOUNT_MAX_REQUESTS;
        else process.env.PASSWORD_RESET_RATE_LIMIT_ACCOUNT_MAX_REQUESTS = previousResetLimit;
      }

      await assert.rejects(() => AuditModel.updateOne({}, { $set: { action: 'changed' } }));
      await assert.rejects(() => AuditModel.deleteOne({}));

      await mongoose.disconnect();
      const unavailable = await request(app.getHttpServer()).get('/api/health').expect(503);
      assert.equal(unavailable.body.code, 'INTERNAL_ERROR');
      assert.equal(unavailable.body.message, 'An unexpected error occurred.');
      assert.equal(unavailable.body.requestId, unavailable.headers['x-request-id']);
    } finally {
      await app?.close();
      if (mongoose.connection.readyState === 0) await mongoose.connect(parsedUri.toString());
      await mongoose.connection.dropDatabase().catch(() => undefined);
      await mongoose.connection
        .useDb(immutableDatabaseName)
        .dropDatabase()
        .catch(() => undefined);
      delete process.env.MONGODB_IMMUTABLE_DATABASE;
      await mongoose.disconnect();
    }
  },
);

function cookiePair(cookies: string[] | string | undefined, name: string): string {
  const header = Array.isArray(cookies) ? cookies : cookies ? [cookies] : [];
  const cookie = [...header]
    .reverse()
    .find((entry) => entry.startsWith(`${name}=`))
    ?.split(';', 1)[0];
  assert.ok(cookie, `expected ${name} cookie`);
  return cookie;
}

function combineCookies(cookies: string[] | string | undefined, names: string[]): string {
  return names.map((name) => cookiePair(cookies, name)).join('; ');
}
