import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import mongoose from 'mongoose';
import { Permission } from '@franchise-crm/shared';
import type { Actor } from '../src/common/actor';

const testUri = process.env.MONGODB_TEST_URI;

test(
  'application approval creates one plan draft invoice transactionally in MongoDB',
  { skip: testUri ? false : 'Set MONGODB_TEST_URI to a test-only MongoDB replica set.' },
  async () => {
    if (!testUri) throw new Error('MONGODB_TEST_URI is required for this integration test.');
    const parsedUri = new URL(testUri);
    assert.match(parsedUri.pathname, /(?:^|_)test(?:_|$)/i);
    const databaseName = `crm_test_${randomUUID().replaceAll('-', '')}`;
    process.env.MONGODB_IMMUTABLE_DATABASE = `${databaseName}_immutable`;
    parsedUri.pathname = `/${databaseName}`;

    const [
      { ApplicationModel, PartnerModel, PartnerUserModel },
      { AuditModel, EmailOutboxModel, PasswordResetModel, RoleModel, UserModel },
      { InvoiceModel, NumberSequenceModel, PlanModel },
      { ApplicationsService },
      { PartnersRepository },
      { InvoiceRepository },
      { PlanRepository },
      { PlanApplicationInvoiceService },
      { PlanIdEntitlementModel },
      { PlanIdAllocationRepository },
    ] = await Promise.all([
      import('../src/modules/partners/models'),
      import('../src/modules/identity/models'),
      import('../src/modules/billing/models'),
      import('../src/modules/partners/applications.service'),
      import('../src/modules/partners/partners.repository'),
      import('../src/modules/billing/invoice.repository'),
      import('../src/modules/billing/plan.repository'),
      import('../src/modules/billing/application-invoice.service'),
      import('../src/modules/billing/plan-id-allocation.models'),
      import('../src/modules/billing/plan-id-allocation.repository'),
    ]);

    await mongoose.connect(parsedUri.toString());
    const indexes = [
      ApplicationModel,
      PartnerModel,
      PartnerUserModel,
      AuditModel,
      EmailOutboxModel,
      PasswordResetModel,
      RoleModel,
      UserModel,
      InvoiceModel,
      NumberSequenceModel,
      PlanModel,
      PlanIdEntitlementModel,
    ];
    try {
      await Promise.all(indexes.map((model) => model.init()));
      const tier = 'master_distributor';
      await RoleModel.create({
        key: tier,
        name: 'Master distributor',
        kind: 'partner',
        permissions: [],
        system: true,
      });
      const plan = await PlanModel.create({
        key: `approval-${randomUUID()}`,
        name: 'Mongo acceptance plan',
        tier,
        priceMinPaise: 80_000,
        priceMaxPaise: 120_000,
        idQuota: 10,
        gstRateBp: 1_800,
        features: {},
        active: true,
      });
      const actor: Actor = {
        userId: new mongoose.Types.ObjectId().toHexString(),
        kind: 'admin',
        roleKeys: ['kyc_reviewer'],
        permissions: new Set([Permission.applicationsReview]),
      };
      const applications = new ApplicationsService(
        {} as never,
        new PartnersRepository(),
        new PlanApplicationInvoiceService(
          new PlanRepository(),
          new InvoiceRepository(),
          new PlanIdAllocationRepository(),
        ),
      );

      const application = await ApplicationModel.create({
        applicantName: 'Mongo Acceptance Applicant',
        email: `approval-${randomUUID()}@example.test`,
        mobile: '+919876543210',
        businessName: 'Mongo Acceptance Business',
        legalType: 'Sole proprietorship',
        city: 'New Delhi',
        state: 'Delhi',
        pin: '110001',
        requestedTier: tier,
        emailVerificationTokenHash: randomUUID(),
        emailVerificationExpiresAt: new Date(Date.now() + 60_000),
        emailVerifiedAt: new Date(),
        status: 'submitted',
      });
      const approved = await applications.approve(String(application._id), actor, {
        planId: String(plan._id),
        amountPaise: 100_000,
      });
      const draft = await InvoiceModel.findOne({ applicationId: application._id }).lean();
      assert.ok(draft);
      assert.equal(approved.status, 'pending_payment');
      assert.equal(approved.invoiceId, String(draft._id));
      assert.equal(draft.kind, 'plan');
      assert.equal(draft.status, 'draft');
      assert.equal(String(draft.planId), String(plan._id));
      assert.equal(draft.subtotalPaise, 100_000);
      assert.equal(draft.taxPaise, 18_000);
      assert.equal(draft.totalPaise, 118_000);
      assert.equal(draft.issuedAt, undefined);
      assert.equal(await NumberSequenceModel.countDocuments({ key: 'invoice' }), 0);
      assert.equal(await InvoiceModel.countDocuments({ applicationId: application._id }), 1);
      const entitlement = await PlanIdEntitlementModel.findOne({
        applicationId: application._id,
      }).lean();
      assert.ok(entitlement);
      assert.equal(String(entitlement.partnerId), String(draft.partnerId));
      assert.equal(String(entitlement.invoiceId), String(draft._id));
      assert.equal(entitlement.quotaSnapshot, plan.idQuota);
      assert.equal(entitlement.status, 'awaiting_payment');

      const createdPartner = await PartnerModel.findById(draft.partnerId).lean();
      assert.ok(createdPartner);
      assert.equal(String(draft.partnerId), String(createdPartner._id));
      assert.equal(createdPartner.status, 'pending_payment');
      assert.equal(String(createdPartner.applicationId), String(application._id));
      assert.ok(await PartnerUserModel.exists({ partnerId: createdPartner._id, role: 'owner' }));
      assert.equal((await ApplicationModel.findById(application._id).lean())?.status, 'approved');
      assert.equal(
        await AuditModel.countDocuments({
          entity: 'application',
          entityId: String(application._id),
        }),
        1,
      );
      assert.equal(await EmailOutboxModel.countDocuments({ to: application.email }), 1);
      assert.equal(
        await PasswordResetModel.countDocuments({ userId: createdPartner.ownerUserId }),
        1,
      );

      await assert.rejects(
        applications.approve(String(application._id), actor, {
          planId: String(plan._id),
          amountPaise: 100_000,
        }),
        /not available for approval/i,
      );
      assert.equal(await InvoiceModel.countDocuments({ applicationId: application._id }), 1);
      assert.equal(
        await PlanIdEntitlementModel.countDocuments({ applicationId: application._id }),
        1,
      );

      const invalidApplication = await ApplicationModel.create({
        applicantName: 'Invalid Band Applicant',
        email: `invalid-${randomUUID()}@example.test`,
        mobile: '+919876543211',
        businessName: 'Invalid Band Business',
        legalType: 'Sole proprietorship',
        city: 'New Delhi',
        state: 'Delhi',
        pin: '110001',
        requestedTier: tier,
        emailVerificationTokenHash: randomUUID(),
        emailVerificationExpiresAt: new Date(Date.now() + 60_000),
        emailVerifiedAt: new Date(),
        status: 'submitted',
      });
      await assert.rejects(
        applications.approve(String(invalidApplication._id), actor, {
          planId: String(plan._id),
          amountPaise: 79_999,
        }),
        /outside the configured price band/i,
      );
      assert.equal(await PartnerModel.countDocuments({ applicationId: invalidApplication._id }), 0);
      assert.equal(await UserModel.countDocuments({ email: invalidApplication.email }), 0);
      assert.equal(await InvoiceModel.countDocuments({ applicationId: invalidApplication._id }), 0);
      assert.equal(
        await PlanIdEntitlementModel.countDocuments({ applicationId: invalidApplication._id }),
        0,
      );
      assert.equal(
        (await ApplicationModel.findById(invalidApplication._id).lean())?.status,
        'submitted',
      );
    } finally {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  },
);
