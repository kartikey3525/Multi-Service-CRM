import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import mongoose, { Types } from 'mongoose';
import { Permission } from '@franchise-crm/shared';
import type { Actor } from '../src/common/actor';

const testUri = process.env.MONGODB_TEST_URI;

test(
  'M8-05 partner commission reads are paginated, safe, and hierarchy scoped',
  { skip: testUri ? false : 'Set MONGODB_TEST_URI to a test-only MongoDB replica set.' },
  async () => {
    assert.ok(testUri);
    const parsed = new URL(testUri);
    const dbName = `crm_test_cr_${randomUUID().replaceAll('-', '')}`;
    parsed.pathname = `/${dbName}`;
    process.env.MONGODB_IMMUTABLE_DATABASE = `${dbName}_immutable`;
    const [{ CommissionFoundationRepository }, { CommissionEntryModel }, { PartnerModel }] =
      await Promise.all([
        import('../src/modules/commissions/commission-foundation.repository'),
        import('../src/modules/commissions/commission.models'),
        import('../src/modules/partners/models'),
      ]);
    await mongoose.connect(parsed.toString());
    const root = new Types.ObjectId();
    const child = new Types.ObjectId();
    const outsider = new Types.ObjectId();
    const actor: Actor = {
      userId: new Types.ObjectId().toHexString(),
      kind: 'partner',
      partnerId: root.toHexString(),
      partnerPath: [root.toHexString(), child.toHexString()],
      roleKeys: [],
      permissions: new Set([Permission.commissionsRead]),
    };
    try {
      await PartnerModel.create([
        {
          _id: root,
          code: 'ROOT',
          path: [root],
          tier: 'master_distributor',
          status: 'active',
          applicationId: new Types.ObjectId(),
          ownerUserId: new Types.ObjectId(),
          businessName: 'Root',
          legalType: 'llp',
          mobile: '9999999999',
          email: 'root@example.com',
          city: 'Pune',
          state: 'MH',
          pin: '411001',
        },
        {
          _id: child,
          code: 'CHILD',
          path: [root, child],
          tier: 'retailer',
          status: 'active',
          applicationId: new Types.ObjectId(),
          ownerUserId: new Types.ObjectId(),
          businessName: 'Child',
          legalType: 'llp',
          mobile: '9999999998',
          email: 'child@example.com',
          city: 'Pune',
          state: 'MH',
          pin: '411002',
        },
        {
          _id: outsider,
          code: 'OTHER',
          path: [outsider],
          tier: 'retailer',
          status: 'active',
          applicationId: new Types.ObjectId(),
          ownerUserId: new Types.ObjectId(),
          businessName: 'Other',
          legalType: 'llp',
          mobile: '9999999997',
          email: 'other@example.com',
          city: 'Pune',
          state: 'MH',
          pin: '411003',
        },
      ]);
      await CommissionEntryModel.create([
        {
          walletId: new Types.ObjectId(),
          partnerId: root,
          orderId: new Types.ObjectId(),
          type: 'commission',
          direction: 'credit',
          amountPaise: 100,
          sourcePaise: 1000,
          ruleVersion: 1,
          idempotencyKey: `m8-05-root-${randomUUID()}`,
          createdBy: new Types.ObjectId(),
        },
        {
          walletId: new Types.ObjectId(),
          partnerId: child,
          orderId: new Types.ObjectId(),
          type: 'commission',
          direction: 'credit',
          amountPaise: 200,
          sourcePaise: 2000,
          ruleVersion: 1,
          idempotencyKey: `m8-05-child-${randomUUID()}`,
          createdBy: new Types.ObjectId(),
        },
        {
          walletId: new Types.ObjectId(),
          partnerId: outsider,
          orderId: new Types.ObjectId(),
          type: 'commission',
          direction: 'credit',
          amountPaise: 300,
          sourcePaise: 3000,
          ruleVersion: 1,
          idempotencyKey: `m8-05-other-${randomUUID()}`,
          createdBy: new Types.ObjectId(),
        },
      ]);
      const repository = new CommissionFoundationRepository();
      const own = await repository.listCommissions(actor, { page: 1, pageSize: 25 });
      assert.equal(own.total, 1);
      const downline = await repository.listDownlineCommissions(actor, { page: 1, pageSize: 25 });
      assert.equal(downline.total, 1);
      assert.equal(downline.items[0]?.amountPaise, 200);
      assert.throws(
        () =>
          repository.listCommissions(
            { ...actor, permissions: new Set() },
            { page: 1, pageSize: 25 },
          ),
        /permission/i,
      );
    } finally {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.useDb(`${dbName}_immutable`).dropDatabase();
      await mongoose.disconnect();
    }
  },
);
