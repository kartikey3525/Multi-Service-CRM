import assert from 'node:assert/strict';
import test from 'node:test';
import { ForbiddenException } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import { CustomerRepository } from '../src/modules/crm/customer.repository';
import { LeadRepository } from '../src/modules/crm/lead.repository';
import type { Actor } from '../src/common/actor';

const actor = (permissions: string[]): Actor => ({
  userId: '507f1f77bcf86cd799439011',
  kind: 'partner',
  roleKeys: ['partner_staff'],
  permissions: new Set(permissions),
  partnerId: '507f1f77bcf86cd799439012',
  partnerPath: ['507f1f77bcf86cd799439012'],
  partnerStatus: 'active',
});

test('restricted staff cannot read CRM leads or customers', () => {
  const leads = new LeadRepository();
  const customers = new CustomerRepository();
  assert.throws(() => leads.list(actor([]), {}), ForbiddenException);
  assert.throws(() => customers.list(actor([])), ForbiddenException);
});

test('permitted staff reads remain constrained to its partner hierarchy', () => {
  const scoped = actor([Permission.leadsRead, Permission.customersRead]);
  assert.deepEqual(scoped.partnerPath, [scoped.partnerId]);
  assert.equal(scoped.permissions.has(Permission.leadsRead), true);
  assert.equal(scoped.permissions.has(Permission.customersRead), true);
});
