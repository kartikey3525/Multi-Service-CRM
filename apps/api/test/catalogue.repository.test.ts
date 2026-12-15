import assert from 'node:assert/strict';
import test from 'node:test';
import { Permission } from '@franchise-crm/shared';
import {
  assertServiceActivationAllowed,
  CatalogueRepository,
} from '../src/modules/catalogue/catalogue.repository';
import { CatalogueService } from '../src/modules/catalogue/catalogue.service';
import type { Actor } from '../src/common/actor';

const repository = new CatalogueRepository();
const actor = (kind: Actor['kind'], permissions: string[]): Actor => ({
  userId: '507f1f77bcf86cd799439011',
  kind,
  roleKeys: [],
  permissions: new Set(permissions),
  ...(kind === 'partner'
    ? { partnerId: '507f1f77bcf86cd799439012', partnerPath: ['507f1f77bcf86cd799439012'] }
    : {}),
});

test('synthetic services cannot activate before OA-03 owner terms', () => {
  assert.throws(() => assertServiceActivationAllowed(true), /OA-03/);
  assert.doesNotThrow(() => assertServiceActivationAllowed(false));
});

test('service management rejects a finance actor without services.manage before database access', async () => {
  await assert.rejects(
    () => repository.listForManagement(actor('admin', [Permission.plansManage])),
    /Permission denied/,
  );
});

test('published forms require partner identity and services.read permission', async () => {
  await assert.rejects(
    () => repository.findPublishedFormForPartner(actor('partner', []), '507f1f77bcf86cd799439013'),
    /Permission denied/,
  );
  await assert.rejects(
    () =>
      repository.findPublishedFormForPartner(
        actor('admin', [Permission.servicesRead]),
        '507f1f77bcf86cd799439013',
      ),
    /Permission denied/,
  );
});

test('form management requires services.read on an admin actor', async () => {
  await assert.rejects(
    () => repository.findFormForManagement(actor('admin', []), '507f1f77bcf86cd799439013'),
    /Permission denied/,
  );
});

test('catalogue list pages are bounded and preserve total count metadata', async () => {
  const service = new CatalogueService(
    {
      listPublicServices: async (page: number, pageSize: number) => {
        assert.equal(page, 2);
        assert.equal(pageSize, 25);
        return { items: [], total: 31 };
      },
    } as unknown as CatalogueRepository,
    {} as never,
  );
  assert.deepEqual(await service.publicServices('2', '25'), {
    items: [],
    total: 31,
    page: 2,
    pageSize: 25,
  });
  await assert.rejects(() => service.publicServices('0', '25'), /Page must be positive/);
  await assert.rejects(() => service.publicServices('1', '101'), /Page must be positive/);
});

test('needs-review report is permissioned, paginated, and exposes safe metadata', async () => {
  const service = new CatalogueService(
    {
      listNeedsReview: async (admin: Actor, page: number, pageSize: number) => {
        assert.equal(admin.kind, 'admin');
        assert.equal(page, 2);
        assert.equal(pageSize, 25);
        return {
          items: [
            {
              key: 'synthetic-gst-registration',
              name: 'SYNTHETIC GST registration',
              category: 'synthetic',
              active: false,
              needsReview: true,
              priceConfigured: false,
              requiredDocuments: ['synthetic-id'],
              turnaroundHours: 24,
            },
          ],
          total: 26,
        };
      },
    } as unknown as CatalogueRepository,
    {} as never,
  );
  const result = await service.needsReviewReport(
    actor('admin', [Permission.servicesManage]),
    '2',
    '25',
  );
  assert.deepEqual(result, {
    items: [
      {
        key: 'synthetic-gst-registration',
        name: 'SYNTHETIC GST registration',
        category: 'synthetic',
        active: false,
        needsReview: true,
        priceConfigured: false,
        requiredDocuments: ['synthetic-id'],
        turnaroundHours: 24,
      },
    ],
    total: 26,
    page: 2,
    pageSize: 25,
  });
  await assert.rejects(
    () => repository.listNeedsReview(actor('admin', [Permission.plansManage])),
    /Permission denied/,
  );
});
