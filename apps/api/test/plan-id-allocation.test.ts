import assert from 'node:assert/strict';
import test from 'node:test';
import { ForbiddenException } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { Actor } from '../src/common/actor';
import { PlanIdAllocationService } from '../src/modules/billing/plan-id-allocation.service';
import { planIdEntitlementStatus } from '../src/modules/billing/plan-id-allocation-policy';

test('plan ID quota is not allocated before the invoice is paid', () => {
  assert.equal(planIdEntitlementStatus(0, false), 'awaiting_payment');
  assert.equal(planIdEntitlementStatus(12, false), 'awaiting_payment');
  assert.equal(planIdEntitlementStatus(null, false), 'awaiting_payment');
});

test('zero, positive, and unset quotas stay closed until an allocation policy is configured', () => {
  assert.equal(planIdEntitlementStatus(0, true), 'policy_required');
  assert.equal(planIdEntitlementStatus(12, true), 'policy_required');
  assert.equal(planIdEntitlementStatus(null, true), 'policy_required');
});

test('fractional and unsafe quota snapshots are rejected instead of being coerced', () => {
  assert.throws(() => planIdEntitlementStatus(1.5, true), RangeError);
  assert.throws(() => planIdEntitlementStatus(Number.MAX_SAFE_INTEGER + 1, true), RangeError);
});

test('partner entitlement reads require invoice permission before repository access', async () => {
  let calls = 0;
  const service = new PlanIdAllocationService({
    listForActor: async () => {
      calls += 1;
      return [];
    },
  } as never);
  const actor: Actor = {
    userId: '507f1f77bcf86cd799439010',
    kind: 'partner',
    roleKeys: ['staff'],
    partnerPath: ['507f1f77bcf86cd799439011'],
    permissions: new Set(),
  };
  await assert.rejects(service.listForPartner(actor), ForbiddenException);
  assert.equal(calls, 0);
});

test('admin actors cannot use the partner entitlement view', async () => {
  const service = new PlanIdAllocationService({ listForActor: async () => [] } as never);
  const actor: Actor = {
    userId: '507f1f77bcf86cd799439010',
    kind: 'admin',
    roleKeys: ['super_admin'],
    permissions: new Set([Permission.invoicesRead]),
  };
  await assert.rejects(service.listForPartner(actor), ForbiddenException);
});

test('partner status response is validated and omits internal record identifiers', async () => {
  const service = new PlanIdAllocationService({
    listForActor: async () => [
      {
        invoiceId: '507f1f77bcf86cd799439013',
        planId: '507f1f77bcf86cd799439012',
        quotaSnapshot: null,
        status: 'policy_required',
        createdAt: new Date('2026-11-30T00:00:00.000Z'),
        updatedAt: new Date('2026-11-30T00:00:00.000Z'),
        partnerId: '507f1f77bcf86cd799439011',
      },
    ],
  } as never);
  const result = await service.listForPartner({
    userId: '507f1f77bcf86cd799439010',
    kind: 'partner',
    roleKeys: ['retailer'],
    partnerPath: ['507f1f77bcf86cd799439011'],
    permissions: new Set([Permission.invoicesRead]),
  });
  assert.deepEqual(result.items[0], {
    quotaSnapshot: null,
    status: 'policy_required',
    createdAt: '2026-11-30T00:00:00.000Z',
    updatedAt: '2026-11-30T00:00:00.000Z',
  });
  assert.equal('partnerId' in result.items[0]!, false);
  assert.equal('invoiceId' in result.items[0]!, false);
  assert.equal('planId' in result.items[0]!, false);
});
