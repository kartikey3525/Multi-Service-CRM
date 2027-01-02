import assert from 'node:assert/strict';
import test from 'node:test';
import { BadRequestException } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import { validateStaffPermissions } from './partner-team.controller';

test('partner team permission subset deduplicates approved permissions', () => {
  assert.deepEqual(
    validateStaffPermissions([Permission.ordersRead, Permission.ordersRead, Permission.leadsRead]),
    [Permission.ordersRead, Permission.leadsRead],
  );
});

test('partner team permission subset rejects escalation permissions', () => {
  assert.throws(
    () => validateStaffPermissions([Permission.teamManage]),
    (error: unknown) => error instanceof BadRequestException && /not allowed/i.test(error.message),
  );
});
