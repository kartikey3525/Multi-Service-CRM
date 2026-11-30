import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { Module } from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { NestFactory } from '@nestjs/core';
import type { NextFunction, Request as ExpressRequest, Response as ExpressResponse } from 'express';
import mongoose from 'mongoose';
import request from 'supertest';

const testUri = process.env.MONGODB_TEST_URI;

test(
  'invoice lifecycle and payment recording are transactional, permission guarded and partner scoped',
  { skip: testUri ? false : 'Set MONGODB_TEST_URI to a test-only MongoDB replica set.' },
  async () => {
    if (!testUri) throw new Error('MONGODB_TEST_URI is required.');
    const parsedUri = new URL(testUri);
    assert.match(parsedUri.pathname, /(?:^|_)test(?:_|$)/i);
    const databaseName = `crm_test_payment_${randomUUID().replaceAll('-', '')}`;
    process.env.MONGODB_IMMUTABLE_DATABASE = `${databaseName}_immutable`;
    parsedUri.pathname = `/${databaseName}`;

    const [
      { BillingController, AdminBillingController, AdminBillingInstructionsController },
      { InvoiceRepository },
      { PaymentService },
      { InvoiceLifecycleService },
      { AuditService },
      { PermissionGuard },
      { SessionService },
      { PartnersRepository },
      { EmailOutboxRepository },
      { WalletRepository },
      { WalletModel },
      { AuditModel, EmailOutboxModel, RoleModel, UserModel },
      { PartnerModel, PartnerUserModel },
      {
        BillingPaymentInstructionsModel,
        InvoiceModel,
        PaymentModel,
        NumberSequenceModel,
        PlanModel,
      },
      { PlanRepository },
      { PlanQuoteService },
      { PaymentInstructionsRepository },
      { PaymentInstructionsService },
      { PlanIdEntitlementModel },
      { PlanIdAllocationRepository },
      { PlanIdAllocationService },
    ] = await Promise.all([
      import('../src/modules/billing/billing.controller'),
      import('../src/modules/billing/invoice.repository'),
      import('../src/modules/billing/payment.service'),
      import('../src/modules/billing/invoice-lifecycle.service'),
      import('../src/modules/identity/audit.service'),
      import('../src/modules/identity/permission.guard'),
      import('../src/modules/identity/session.service'),
      import('../src/modules/partners/partners.repository'),
      import('../src/modules/notifications/email-outbox.repository'),
      import('../src/modules/wallet/wallet.repository'),
      import('../src/modules/wallet/models'),
      import('../src/modules/identity/models'),
      import('../src/modules/partners/models'),
      import('../src/modules/billing/models'),
      import('../src/modules/billing/plan.repository'),
      import('../src/modules/billing/plan-quote.service'),
      import('../src/modules/billing/payment-instructions.repository'),
      import('../src/modules/billing/payment-instructions.service'),
      import('../src/modules/billing/plan-id-allocation.models'),
      import('../src/modules/billing/plan-id-allocation.repository'),
      import('../src/modules/billing/plan-id-allocation.service'),
    ]);

    const now = new Date('2026-11-27T12:00:00.000Z');
    const ownPartnerId = new mongoose.Types.ObjectId();
    const childPartnerId = new mongoose.Types.ObjectId();
    const outsidePartnerId = new mongoose.Types.ObjectId();
    const sessions = new Map<string, { userId: string; kind: 'admin' | 'partner' }>();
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
        InvoiceModel.init(),
        PaymentModel.init(),
        NumberSequenceModel.init(),
        PlanModel.init(),
        BillingPaymentInstructionsModel.init(),
        WalletModel.init(),
        PlanIdEntitlementModel.init(),
      ]);

      const financeRole = await RoleModel.create({
        key: `payment-finance-${randomUUID()}`,
        name: 'Integration Finance',
        kind: 'admin',
        permissions: [
          'invoices.read',
          'invoices.issue',
          'payments.read',
          'payments.record',
          'plans.read',
        ],
        system: false,
      });
      const limitedRole = await RoleModel.create({
        key: `payment-limited-${randomUUID()}`,
        name: 'Integration Limited',
        kind: 'admin',
        permissions: ['payments.read'],
        system: false,
      });
      const partnerRole = await RoleModel.create({
        key: `payment-partner-${randomUUID()}`,
        name: 'Integration Partner',
        kind: 'partner',
        permissions: ['invoices.read', 'payments.read', 'plans.read'],
        system: false,
      });
      const financeUser = await UserModel.create({
        email: `finance-${randomUUID()}@example.test`,
        name: 'Integration Finance',
        passwordHash: 'not-used-by-test-session',
        kind: 'admin',
        status: 'active',
        roleIds: [financeRole._id],
        totpEnabled: true,
        failedLogins: 0,
      });
      const limitedUser = await UserModel.create({
        email: `limited-${randomUUID()}@example.test`,
        name: 'Integration Limited',
        passwordHash: 'not-used-by-test-session',
        kind: 'admin',
        status: 'active',
        roleIds: [limitedRole._id],
        totpEnabled: true,
        failedLogins: 0,
      });
      const partnerUser = await UserModel.create({
        email: `partner-${randomUUID()}@example.test`,
        name: 'Integration Partner',
        passwordHash: 'not-used-by-test-session',
        kind: 'partner',
        status: 'active',
        roleIds: [partnerRole._id],
        totpEnabled: true,
        failedLogins: 0,
      });
      const partnerRecord = (
        _id: mongoose.Types.ObjectId,
        code: string,
        status: 'pending_payment' | 'active' | 'suspended',
        path: mongoose.Types.ObjectId[],
      ) => ({
        _id,
        code,
        path,
        tier: 'retailer' as const,
        status,
        applicationId: new mongoose.Types.ObjectId(),
        ownerUserId: partnerUser._id,
        businessName: `Business ${code}`,
        legalType: 'proprietorship',
        mobile: '9876543210',
        email: `${code.toLowerCase()}@example.test`,
        city: 'Pune',
        state: 'Maharashtra',
        pin: '411001',
      });
      const activationPartnerId = new mongoose.Types.ObjectId();
      const suspendedPartnerId = new mongoose.Types.ObjectId();
      await PartnerModel.create([
        partnerRecord(ownPartnerId, `OWN-${randomUUID().slice(0, 8)}`, 'active', [ownPartnerId]),
        partnerRecord(childPartnerId, `CHILD-${randomUUID().slice(0, 8)}`, 'active', [
          ownPartnerId,
          childPartnerId,
        ]),
        partnerRecord(outsidePartnerId, `OUT-${randomUUID().slice(0, 8)}`, 'active', [
          outsidePartnerId,
        ]),
        partnerRecord(
          activationPartnerId,
          `PENDING-${randomUUID().slice(0, 8)}`,
          'pending_payment',
          [activationPartnerId],
        ),
        partnerRecord(suspendedPartnerId, `SUSPENDED-${randomUUID().slice(0, 8)}`, 'suspended', [
          suspendedPartnerId,
        ]),
      ]);
      await PartnerUserModel.create({
        partnerId: ownPartnerId,
        userId: partnerUser._id,
        role: 'owner',
        staffPermissions: [],
        status: 'active',
      });
      const financeSession = 'finance-session';
      const limitedSession = 'limited-session';
      const partnerSession = 'partner-session';
      sessions.set(financeSession, { userId: String(financeUser._id), kind: 'admin' });
      sessions.set(limitedSession, { userId: String(limitedUser._id), kind: 'admin' });
      sessions.set(partnerSession, { userId: String(partnerUser._id), kind: 'partner' });
      class PaymentTestModule {}
      Module({
        controllers: [
          BillingController,
          AdminBillingController,
          AdminBillingInstructionsController,
        ],
        providers: [
          InvoiceRepository,
          PlanRepository,
          PlanQuoteService,
          PaymentInstructionsRepository,
          PaymentInstructionsService,
          PaymentService,
          PlanIdAllocationRepository,
          PlanIdAllocationService,
          EmailOutboxRepository,
          WalletRepository,
          InvoiceLifecycleService,
          AuditService,
          PartnersRepository,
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
      })(PaymentTestModule);

      app = await NestFactory.create(PaymentTestModule, { logger: false });
      app.use((req: ExpressRequest, _res: ExpressResponse, next: NextFunction) => {
        (req as ExpressRequest & { ip: string }).ip = '198.51.100.17';
        next();
      });
      app.setGlobalPrefix('api');
      await app.init();
      const http = app.getHttpServer();

      await request(http)
        .get('/api/v1/admin/billing/payment-instructions')
        .set('x-test-session', financeSession)
        .expect(404);
      await request(http)
        .get('/api/v1/admin/billing/payment-instructions')
        .set('x-test-session', limitedSession)
        .expect(403);
      await request(http)
        .get('/api/v1/admin/billing/payment-instructions')
        .set('x-test-session', partnerSession)
        .expect(403);
      const unconfiguredInvoice = await InvoiceModel.create({
        number: `DRAFT-${randomUUID()}`,
        financialYear: '2026-27',
        kind: 'plan',
        partnerId: ownPartnerId,
        lines: [{ description: 'Configuration guard', quantity: 1, unitPaise: 100, gstRateBp: 0 }],
        subtotalPaise: 100,
        taxPaise: 0,
        totalPaise: 100,
        status: 'draft',
      });
      await request(http)
        .post(`/api/v1/admin/billing/invoices/${String(unconfiguredInvoice._id)}/issue`)
        .set('x-test-session', financeSession)
        .expect(400);
      assert.equal((await InvoiceModel.findById(unconfiguredInvoice._id).lean())?.status, 'draft');
      assert.equal(await NumberSequenceModel.countDocuments(), 0);
      await InvoiceModel.deleteOne({ _id: unconfiguredInvoice._id });
      const instructions = {
        beneficiaryName: 'Service Network Pvt Ltd',
        bankName: 'Example Bank',
        accountNumber: '001234567890',
        ifscCode: 'ABCD0123456',
        upiVpa: 'payments@example',
      };
      await request(http)
        .put('/api/v1/admin/billing/payment-instructions')
        .set('x-test-session', limitedSession)
        .send(instructions)
        .expect(403);
      await request(http)
        .put('/api/v1/admin/billing/payment-instructions')
        .set('x-test-session', partnerSession)
        .send(instructions)
        .expect(403);
      await request(http)
        .put('/api/v1/admin/billing/payment-instructions')
        .set('x-test-session', financeSession)
        .send({ ...instructions, unexpected: 'no' })
        .expect(400);
      await request(http)
        .put('/api/v1/admin/billing/payment-instructions')
        .set('x-test-session', financeSession)
        .send(instructions)
        .expect(200, instructions);
      const storedInstructions =
        await BillingPaymentInstructionsModel.findById('payment_instructions').lean();
      assert.ok(storedInstructions);
      assert.equal(String(storedInstructions.updatedBy), String(financeUser._id));
      assert.equal(
        await AuditModel.countDocuments({ action: 'billing.payment_instructions.updated' }),
        1,
      );

      const activePlan = await PlanModel.create({
        key: `quote-${randomUUID()}`,
        name: 'Quote test plan',
        tier: 'retailer',
        priceMinPaise: 1,
        priceMaxPaise: 20_000,
        idQuota: 5,
        gstRateBp: 1_800,
        features: {},
        active: true,
      });
      const inactivePlan = await PlanModel.create({
        key: `inactive-${randomUUID()}`,
        name: 'Inactive test plan',
        tier: 'retailer',
        priceMinPaise: 1,
        priceMaxPaise: 20_000,
        idQuota: 5,
        gstRateBp: 1_800,
        features: {},
        active: false,
      });
      const plansBeforeQuote = await PlanModel.countDocuments();
      const partnerPlans = await request(http)
        .get('/api/v1/billing/plans')
        .set('x-test-session', partnerSession)
        .expect(200);
      assert.deepEqual(
        partnerPlans.body.map((plan: { _id: string }) => plan._id),
        [String(activePlan._id)],
      );
      const quote = await request(http)
        .post(`/api/v1/billing/plans/${String(activePlan._id)}/quote`)
        .set('x-test-session', partnerSession)
        .send({ amountPaise: 3 })
        .expect(200);
      assert.deepEqual(quote.body, {
        planId: String(activePlan._id),
        planName: activePlan.name,
        tier: 'retailer',
        amountPaise: 3,
        gstRateBp: 1_800,
        gstPaise: 1,
        totalPaise: 4,
        currency: 'INR',
      });
      await request(http)
        .post(`/api/v1/billing/plans/${String(activePlan._id)}/quote`)
        .set('x-test-session', partnerSession)
        .send({ amountPaise: 1 })
        .expect(200);
      await request(http)
        .post(`/api/v1/billing/plans/${String(activePlan._id)}/quote`)
        .set('x-test-session', partnerSession)
        .send({ amountPaise: 20_000 })
        .expect(200);
      await request(http)
        .post(`/api/v1/billing/plans/${String(activePlan._id)}/quote`)
        .set('x-test-session', partnerSession)
        .send({ amountPaise: 20_001 })
        .expect(400);
      await request(http)
        .post(`/api/v1/billing/plans/${String(inactivePlan._id)}/quote`)
        .set('x-test-session', partnerSession)
        .send({ amountPaise: 1 })
        .expect(404);
      await request(http)
        .get('/api/v1/billing/plans')
        .set('x-test-session', limitedSession)
        .expect(403);
      await request(http)
        .post(`/api/v1/billing/plans/${String(activePlan._id)}/quote`)
        .set('x-test-session', limitedSession)
        .send({ amountPaise: 3 })
        .expect(403);
      assert.equal(await PlanModel.countDocuments(), plansBeforeQuote);

      const emptyPartnerSummary = await request(http)
        .get('/api/v1/billing/invoices/summary')
        .set('x-test-session', partnerSession)
        .expect(200);
      assert.deepEqual(emptyPartnerSummary.body, {
        currency: 'INR',
        invoiceCount: 0,
        totalPaise: 0,
        byStatus: {
          draft: { count: 0, totalPaise: 0 },
          issued: { count: 0, totalPaise: 0 },
          paid: { count: 0, totalPaise: 0 },
          void: { count: 0, totalPaise: 0 },
        },
      });

      const issuedInvoice = (partnerId: mongoose.Types.ObjectId, suffix: string) =>
        InvoiceModel.create({
          number: `2026-27/${suffix}`,
          financialYear: '2026-27',
          kind: 'plan',
          partnerId,
          lines: [
            { description: `Plan ${suffix}`, quantity: 1, unitPaise: 10_000, gstRateBp: 1_800 },
          ],
          subtotalPaise: 10_000,
          taxPaise: 1_800,
          totalPaise: 11_800,
          status: 'issued',
          issuedAt: now,
        });
      const ownInvoice = await issuedInvoice(ownPartnerId, '900001');
      const childInvoice = await issuedInvoice(childPartnerId, '900002');
      const outsideInvoice = await issuedInvoice(outsidePartnerId, '900003');
      const upiInvoice = await issuedInvoice(ownPartnerId, '900008');
      const chequeInvoice = await issuedInvoice(ownPartnerId, '900009');
      const draftInvoice = await InvoiceModel.create({
        number: `DRAFT-${randomUUID()}`,
        financialYear: '2026-27',
        kind: 'plan',
        partnerId: ownPartnerId,
        lines: [{ description: 'Plan draft', quantity: 1, unitPaise: 10_000, gstRateBp: 1_800 }],
        subtotalPaise: 10_000,
        taxPaise: 1_800,
        totalPaise: 11_800,
        status: 'draft',
        issuedAt: now,
      });

      await request(http)
        .post(`/api/v1/admin/billing/invoices/${String(draftInvoice._id)}/issue`)
        .set('x-test-session', limitedSession)
        .expect(403);
      await request(http)
        .post(`/api/v1/admin/billing/invoices/${String(draftInvoice._id)}/issue`)
        .set('x-test-session', partnerSession)
        .expect(403);
      const issueResponse = await request(http)
        .post(`/api/v1/admin/billing/invoices/${String(draftInvoice._id)}/issue`)
        .set('x-test-session', financeSession)
        .expect(201);
      assert.equal(issueResponse.body.status, 'issued');
      assert.match(issueResponse.body.number, /^2026-27\/\d{6}$/);
      assert.notEqual(issueResponse.body.number, draftInvoice.number);
      const queuedInstructionEmails = await EmailOutboxModel.find({
        template: 'plan_invoice_payment_instructions',
      }).lean();
      assert.equal(queuedInstructionEmails.length, 1);
      const ownPartnerContact = await PartnerModel.findById(ownPartnerId).lean();
      assert.equal(queuedInstructionEmails[0]?.to, ownPartnerContact?.email);
      assert.equal(queuedInstructionEmails[0]?.variables.invoiceNumber, issueResponse.body.number);
      assert.equal(queuedInstructionEmails[0]?.variables.amountPaise, '11800');
      assert.equal(queuedInstructionEmails[0]?.variables.accountNumber, instructions.accountNumber);
      await request(http)
        .post(`/api/v1/admin/billing/invoices/${String(draftInvoice._id)}/issue`)
        .set('x-test-session', financeSession)
        .expect(409);
      assert.equal(
        await AuditModel.countDocuments({
          entity: 'invoices',
          entityId: String(draftInvoice._id),
        }),
        1,
      );
      assert.equal(
        await NumberSequenceModel.countDocuments({ key: 'invoice', financialYear: '2026-27' }),
        1,
      );
      assert.equal(
        await EmailOutboxModel.countDocuments({ template: 'plan_invoice_payment_instructions' }),
        1,
      );

      const voidResponse = await request(http)
        .post(`/api/v1/admin/billing/invoices/${String(draftInvoice._id)}/void`)
        .set('x-test-session', financeSession)
        .expect(201);
      assert.equal(voidResponse.body.status, 'void');
      assert.equal(voidResponse.body.number, issueResponse.body.number);
      assert.equal(
        await AuditModel.countDocuments({
          entity: 'invoices',
          entityId: String(draftInvoice._id),
        }),
        2,
      );
      await request(http)
        .post(`/api/v1/admin/billing/invoices/${String(draftInvoice._id)}/issue`)
        .set('x-test-session', financeSession)
        .expect(409);
      assert.equal(
        await AuditModel.countDocuments({ entity: 'invoices', entityId: String(draftInvoice._id) }),
        2,
      );

      const draftVoidedDirectly = await InvoiceModel.create({
        number: `DRAFT-${randomUUID()}`,
        financialYear: '2026-27',
        kind: 'plan',
        partnerId: ownPartnerId,
        lines: [{ description: 'Voided draft', quantity: 1, unitPaise: 10_000, gstRateBp: 1_800 }],
        subtotalPaise: 10_000,
        taxPaise: 1_800,
        totalPaise: 11_800,
        status: 'draft',
        issuedAt: now,
      });
      await request(http)
        .post(`/api/v1/admin/billing/invoices/${String(draftVoidedDirectly._id)}/void`)
        .set('x-test-session', limitedSession)
        .expect(403);
      await request(http)
        .post(`/api/v1/admin/billing/invoices/${String(draftVoidedDirectly._id)}/void`)
        .set('x-test-session', partnerSession)
        .expect(403);
      const directVoid = await request(http)
        .post(`/api/v1/admin/billing/invoices/${String(draftVoidedDirectly._id)}/void`)
        .set('x-test-session', financeSession)
        .expect(201);
      assert.equal(directVoid.body.status, 'void');
      assert.equal(directVoid.body.number, draftVoidedDirectly.number);
      assert.equal(
        await AuditModel.countDocuments({
          entity: 'invoices',
          entityId: String(draftVoidedDirectly._id),
        }),
        1,
      );

      const draftsToIssue = await Promise.all(
        [1, 2].map((index) =>
          InvoiceModel.create({
            number: `DRAFT-${randomUUID()}`,
            financialYear: '2026-27',
            kind: 'plan',
            partnerId: ownPartnerId,
            lines: [
              {
                description: `Concurrent draft ${index}`,
                quantity: 1,
                unitPaise: 10_000,
                gstRateBp: 1_800,
              },
            ],
            subtotalPaise: 10_000,
            taxPaise: 1_800,
            totalPaise: 11_800,
            status: 'draft',
            issuedAt: now,
          }),
        ),
      );
      const concurrentIssued = await Promise.all(
        draftsToIssue.map((draft) =>
          request(http)
            .post(`/api/v1/admin/billing/invoices/${String(draft._id)}/issue`)
            .set('x-test-session', financeSession)
            .expect(201),
        ),
      );
      const concurrentNumbers = concurrentIssued
        .map((response) => Number(response.body.number.split('/')[1]))
        .sort((left, right) => left - right);
      const [firstConcurrentNumber, secondConcurrentNumber] = concurrentNumbers;
      assert.ok(firstConcurrentNumber !== undefined && secondConcurrentNumber !== undefined);
      assert.equal(secondConcurrentNumber - firstConcurrentNumber, 1);
      assert.deepEqual(
        [Number(issueResponse.body.number.split('/')[1]), ...concurrentNumbers],
        [1, 2, 3],
      );

      await request(http)
        .post(`/api/v1/admin/billing/invoices/${String(ownInvoice._id)}/payments`)
        .set('x-test-session', financeSession)
        .send({
          amountPaise: 11_800,
          method: 'crypto',
          reference: 'UNSUPPORTED-METHOD-001',
          paidAt: now.toISOString(),
        })
        .expect(400);
      assert.equal((await InvoiceModel.findById(ownInvoice._id).lean())?.status, 'issued');
      assert.equal(await PaymentModel.countDocuments({ invoiceId: ownInvoice._id }), 0);

      const successfulPayment = await request(http)
        .post(`/api/v1/admin/billing/invoices/${String(ownInvoice._id)}/payments`)
        .set('x-test-session', financeSession)
        .send({
          amountPaise: 11_800,
          method: 'bank_transfer',
          reference: ' UTR-UNIQUE-001 ',
          paidAt: now.toISOString(),
          proofFileKey: 'private/payment-proof/receipt-001.pdf',
        })
        .expect(201);
      assert.equal(successfulPayment.body.reference, 'UTR-UNIQUE-001');
      assert.equal('referenceKey' in successfulPayment.body, false);
      assert.equal((await InvoiceModel.findById(ownInvoice._id).lean())?.status, 'paid');
      assert.equal(
        await AuditModel.countDocuments({
          entity: 'payments',
          entityId: successfulPayment.body._id,
        }),
        1,
      );
      const activationInvoice = await InvoiceModel.create({
        number: `ACTIVATION-${randomUUID()}`,
        financialYear: '2026-27',
        kind: 'plan',
        partnerId: activationPartnerId,
        lines: [
          { description: 'New partner plan', quantity: 1, unitPaise: 10_000, gstRateBp: 1_800 },
        ],
        subtotalPaise: 10_000,
        taxPaise: 1_800,
        totalPaise: 11_800,
        status: 'issued',
        issuedAt: now,
      });
      await request(http)
        .post(`/api/v1/admin/billing/invoices/${String(activationInvoice._id)}/payments`)
        .set('x-test-session', financeSession)
        .send({
          amountPaise: 11_800,
          method: 'upi',
          reference: 'PENDING-PARTNER-ACTIVATION-001',
          paidAt: now.toISOString(),
        })
        .expect(201);
      const activatedPartner = await PartnerModel.findById(activationPartnerId).lean();
      assert.equal(activatedPartner?.status, 'active');
      assert.ok(activatedPartner?.activatedAt);
      const activatedWallet = await WalletModel.findOne({ partnerId: activationPartnerId }).lean();
      assert.ok(activatedWallet, 'first activation should provision a wallet');
      assert.equal(activatedWallet?.balancePaise, 0);
      assert.equal(activatedWallet?.heldPaise, 0);
      assert.equal(activatedWallet?.currency, 'INR');
      assert.equal(activatedWallet?.status, 'active');
      assert.equal(activatedWallet?.partnerId.toString(), String(activationPartnerId));
      assert.equal(
        await mongoose.connection.db!.collection('ledger_entries').countDocuments({
          walletId: activatedWallet?._id,
        }),
        0,
      );
      assert.equal(
        await AuditModel.countDocuments({
          action: 'wallet.initialized',
          entity: 'wallets',
          entityId: String(activatedWallet?._id),
        }),
        1,
      );
      const walletRepo = new WalletRepository();
      const partnerWalletActor = {
        userId: String(partnerUser._id),
        kind: 'partner' as const,
        roleKeys: ['partner_owner'],
        permissions: new Set(['wallet.read']),
        partnerPath: [String(activationPartnerId)],
        partnerId: String(activationPartnerId),
        partnerStatus: 'active' as const,
      };
      assert.equal(
        String(
          (await walletRepo.findForActor(partnerWalletActor, String(activationPartnerId)))?._id,
        ),
        String(activatedWallet?._id),
      );
      assert.equal(
        await walletRepo.findForActor(
          { ...partnerWalletActor, partnerPath: [String(outsidePartnerId)] },
          String(activationPartnerId),
        ),
        null,
      );
      await assert.rejects(
        walletRepo.findForActor(
          { ...partnerWalletActor, permissions: new Set() },
          String(activationPartnerId),
        ),
        (error: unknown) => (error as { status?: number }).status === 403,
      );
      assert.equal(
        await AuditModel.countDocuments({
          action: 'partner.activated',
          entity: 'partners',
          entityId: String(activationPartnerId),
        }),
        1,
      );
      const welcomeEmails = await EmailOutboxModel.find({
        template: 'partner_welcome',
        to: activatedPartner?.email,
      }).lean();
      assert.equal(welcomeEmails.length, 1);
      const welcomeVariables =
        welcomeEmails[0]?.variables instanceof Map
          ? Object.fromEntries(welcomeEmails[0].variables)
          : welcomeEmails[0]?.variables;
      assert.equal(welcomeVariables?.partnerName, activatedPartner?.businessName);
      assert.equal(
        welcomeVariables?.loginUrl,
        new URL('/login', process.env.APP_BASE_URL ?? 'http://localhost').toString(),
      );
      await request(http)
        .post(`/api/v1/admin/billing/invoices/${String(activationInvoice._id)}/payments`)
        .set('x-test-session', financeSession)
        .send({
          amountPaise: 11_800,
          method: 'upi',
          reference: 'PENDING-PARTNER-ACTIVATION-001',
          paidAt: now.toISOString(),
        })
        .expect(409);
      assert.equal(await PaymentModel.countDocuments({ invoiceId: activationInvoice._id }), 1);
      assert.equal(await WalletModel.countDocuments({ partnerId: activationPartnerId }), 1);
      assert.equal(
        await AuditModel.countDocuments({
          action: 'wallet.initialized',
          entity: 'wallets',
          entityId: String(activatedWallet?._id),
        }),
        1,
      );
      assert.equal(
        await AuditModel.countDocuments({
          action: 'partner.activated',
          entity: 'partners',
          entityId: String(activationPartnerId),
        }),
        1,
      );
      assert.equal(
        await EmailOutboxModel.countDocuments({
          template: 'partner_welcome',
          to: activatedPartner?.email,
        }),
        1,
      );
      assert.equal((await PartnerModel.findById(ownPartnerId).lean())?.status, 'active');
      assert.equal((await PartnerModel.findById(outsidePartnerId).lean())?.status, 'active');
      const suspendedInvoice = await InvoiceModel.create({
        number: `SUSPENDED-${randomUUID()}`,
        financialYear: '2026-27',
        kind: 'plan',
        partnerId: suspendedPartnerId,
        lines: [
          {
            description: 'Suspended partner plan',
            quantity: 1,
            unitPaise: 10_000,
            gstRateBp: 1_800,
          },
        ],
        subtotalPaise: 10_000,
        taxPaise: 1_800,
        totalPaise: 11_800,
        status: 'issued',
        issuedAt: now,
      });
      const paymentAuditCountBeforeSuspendedAttempt = await AuditModel.countDocuments({
        action: 'record_payment',
      });
      await request(http)
        .post(`/api/v1/admin/billing/invoices/${String(suspendedInvoice._id)}/payments`)
        .set('x-test-session', financeSession)
        .send({
          amountPaise: 11_800,
          method: 'upi',
          reference: 'SUSPENDED-PARTNER-PAYMENT-001',
          paidAt: now.toISOString(),
        })
        .expect(409);
      assert.equal(await WalletModel.countDocuments({ partnerId: suspendedPartnerId }), 0);
      assert.equal(await EmailOutboxModel.countDocuments({ template: 'partner_welcome' }), 1);
      assert.equal((await InvoiceModel.findById(suspendedInvoice._id).lean())?.status, 'issued');
      assert.equal(await PaymentModel.countDocuments({ invoiceId: suspendedInvoice._id }), 0);
      assert.equal(
        await AuditModel.countDocuments({ action: 'record_payment' }),
        paymentAuditCountBeforeSuspendedAttempt,
      );
      assert.equal((await PartnerModel.findById(suspendedPartnerId).lean())?.status, 'suspended');
      for (const [invoice, method, reference] of [
        [upiInvoice, 'upi', 'METHOD-UPI-001'],
        [chequeInvoice, 'cheque', 'METHOD-CHEQUE-001'],
      ] as const) {
        const recorded = await request(http)
          .post(`/api/v1/admin/billing/invoices/${String(invoice._id)}/payments`)
          .set('x-test-session', financeSession)
          .send({ amountPaise: 11_800, method, reference, paidAt: now.toISOString() })
          .expect(201);
        assert.equal(recorded.body.method, method);
      }
      await request(http)
        .post(`/api/v1/admin/billing/invoices/${String(ownInvoice._id)}/void`)
        .set('x-test-session', financeSession)
        .expect(409);
      assert.equal((await InvoiceModel.findById(ownInvoice._id).lean())?.status, 'paid');
      assert.equal(
        await AuditModel.countDocuments({ entity: 'invoices', entityId: String(ownInvoice._id) }),
        0,
      );

      const orderInvoice = await InvoiceModel.create({
        number: `ORDER-${randomUUID()}`,
        financialYear: '2026-27',
        kind: 'order',
        partnerId: ownPartnerId,
        lines: [{ description: 'Order service', quantity: 1, unitPaise: 10_000, gstRateBp: 1_800 }],
        subtotalPaise: 10_000,
        taxPaise: 1_800,
        totalPaise: 11_800,
        status: 'issued',
        issuedAt: now,
      });
      await request(http)
        .post(`/api/v1/admin/billing/invoices/${String(orderInvoice._id)}/void`)
        .set('x-test-session', financeSession)
        .expect(400);
      assert.equal((await InvoiceModel.findById(orderInvoice._id).lean())?.status, 'issued');

      await request(http)
        .post(`/api/v1/admin/billing/invoices/${String(childInvoice._id)}/payments`)
        .set('x-test-session', limitedSession)
        .send({
          amountPaise: 11_800,
          method: 'upi',
          reference: 'LIMITED-ROLE-001',
          paidAt: now.toISOString(),
        })
        .expect(403);
      await request(http)
        .post(`/api/v1/admin/billing/invoices/${String(childInvoice._id)}/payments`)
        .set('x-test-session', partnerSession)
        .send({
          amountPaise: 11_800,
          method: 'upi',
          reference: 'PARTNER-ROLE-001',
          paidAt: now.toISOString(),
        })
        .expect(403);

      const partnerInvoices = await request(http)
        .get('/api/v1/billing/invoices')
        .set('x-test-session', partnerSession)
        .expect(200);
      const visibleInvoiceIds = partnerInvoices.body.map((invoice: { _id: string }) => invoice._id);
      assert.ok(visibleInvoiceIds.includes(String(ownInvoice._id)));
      assert.ok(visibleInvoiceIds.includes(String(childInvoice._id)));
      assert.ok(!visibleInvoiceIds.includes(String(outsideInvoice._id)));
      const partnerPayments = await request(http)
        .get('/api/v1/billing/payments')
        .set('x-test-session', partnerSession)
        .expect(200);
      assert.equal(partnerPayments.body.length, 3);
      assert.equal(partnerPayments.body[0].partnerId, String(ownPartnerId));
      assert.deepEqual(
        new Set(partnerPayments.body.map((payment: { method: string }) => payment.method)),
        new Set(['bank_transfer', 'upi', 'cheque']),
      );
      await request(http)
        .get(`/api/v1/billing/invoices/${String(outsideInvoice._id)}`)
        .set('x-test-session', partnerSession)
        .expect(404);

      const wrongAmountInvoice = await issuedInvoice(ownPartnerId, '900004');
      await request(http)
        .post(`/api/v1/admin/billing/invoices/${String(wrongAmountInvoice._id)}/payments`)
        .set('x-test-session', financeSession)
        .send({
          amountPaise: 11_799,
          method: 'upi',
          reference: 'WRONG-AMOUNT',
          paidAt: now.toISOString(),
        })
        .expect(400);
      assert.equal((await InvoiceModel.findById(wrongAmountInvoice._id).lean())?.status, 'issued');

      const duplicateInvoice = await issuedInvoice(childPartnerId, '900005');
      await request(http)
        .post(`/api/v1/admin/billing/invoices/${String(duplicateInvoice._id)}/payments`)
        .set('x-test-session', financeSession)
        .send({
          amountPaise: 11_800,
          method: 'upi',
          reference: 'utr-unique-001',
          paidAt: now.toISOString(),
        })
        .expect(409);
      assert.equal((await InvoiceModel.findById(duplicateInvoice._id).lean())?.status, 'issued');

      const concurrentInvoices = await Promise.all([
        issuedInvoice(ownPartnerId, '900006'),
        issuedInvoice(childPartnerId, '900007'),
      ]);
      const concurrentResults = await Promise.allSettled(
        concurrentInvoices.map((invoice) =>
          request(http)
            .post(`/api/v1/admin/billing/invoices/${String(invoice._id)}/payments`)
            .set('x-test-session', financeSession)
            .send({
              amountPaise: 11_800,
              method: 'bank_transfer',
              reference: 'CONCURRENT-UTR-001',
              paidAt: now.toISOString(),
            })
            .expect(201),
        ),
      );
      assert.equal(concurrentResults.filter((result) => result.status === 'fulfilled').length, 1);
      const rejected = concurrentResults.find((result) => result.status === 'rejected');
      assert.ok(rejected && rejected.status === 'rejected');
      assert.match(String(rejected.reason.message), /got 409 "Conflict"/);
      assert.equal(await PaymentModel.countDocuments({ referenceKey: 'CONCURRENT-UTR-001' }), 1);

      const allInvoices = await InvoiceModel.find().lean();
      const adminSummary = await request(http)
        .get('/api/v1/billing/invoices/summary')
        .set('x-test-session', financeSession)
        .expect(200);
      assert.equal(adminSummary.body.currency, 'INR');
      assert.equal(adminSummary.body.invoiceCount, allInvoices.length);
      assert.equal(
        adminSummary.body.totalPaise,
        allInvoices.reduce((total, invoice) => total + invoice.totalPaise, 0),
      );
      for (const status of ['draft', 'issued', 'paid', 'void'] as const) {
        const matching = allInvoices.filter((invoice) => invoice.status === status);
        assert.equal(adminSummary.body.byStatus[status].count, matching.length);
        assert.equal(
          adminSummary.body.byStatus[status].totalPaise,
          matching.reduce((total, invoice) => total + invoice.totalPaise, 0),
        );
      }

      const partnerSummary = await request(http)
        .get('/api/v1/billing/invoices/summary')
        .set('x-test-session', partnerSession)
        .expect(200);
      const visiblePartnerInvoices = await InvoiceModel.find({
        partnerId: { $in: [ownPartnerId, childPartnerId] },
      }).lean();
      assert.equal(partnerSummary.body.currency, 'INR');
      assert.equal(partnerSummary.body.invoiceCount, visiblePartnerInvoices.length);
      assert.equal(
        partnerSummary.body.totalPaise,
        visiblePartnerInvoices.reduce((total, invoice) => total + invoice.totalPaise, 0),
      );
      for (const status of ['draft', 'issued', 'paid', 'void'] as const) {
        const matching = visiblePartnerInvoices.filter((invoice) => invoice.status === status);
        assert.equal(partnerSummary.body.byStatus[status].count, matching.length);
        assert.equal(
          partnerSummary.body.byStatus[status].totalPaise,
          matching.reduce((total, invoice) => total + invoice.totalPaise, 0),
        );
      }
      await request(http)
        .get('/api/v1/billing/invoices/summary')
        .set('x-test-session', limitedSession)
        .expect(403);
    } finally {
      await app?.close();
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  },
);
