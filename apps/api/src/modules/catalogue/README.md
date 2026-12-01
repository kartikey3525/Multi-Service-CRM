# Catalogue module

## Purpose

Service categories, services, documents, and versioned forms.

## API

- `GET /v1/services` and `GET /v1/services/categories` are public, active-only,
  integer-paise catalogue reads with bounded `page`/`pageSize` pagination.
- `GET /v1/services/:serviceId/form` requires a partner with `services.read`;
  inactive or unpriced services and services without a published form are hidden.
- `GET/POST/PATCH /v1/admin/services` requires an administrator with
  `services.manage`. `GET /v1/admin/forms` and `GET /v1/admin/forms/:serviceId`
  require `services.read`; `PUT /v1/admin/forms/:serviceId` requires
  `services.manage` and an `expectedVersion` for optimistic concurrency.

Controller -> `CatalogueService` -> `CatalogueRepository` is the only route to
the three global configuration collections: `service_categories`, `services`,
and `form_versions`. They are platform catalogue configuration, not partner-
owned records, so `scopeToActor` does not apply; management methods enforce the
admin kind and permission again in the repository. No partner or order data is
stored in these collections.

## Invariants

- Service prices and costs are safe integer paise; cost cannot exceed configured
  customer price. Public service reads omit internal cost.
- An active service may remain unpriced in admin configuration; it is excluded
  from public/orderable catalogue and partner form reads until finance configures
  a price. Demo/test amounts are illustrative, not approved live bands.
- Each form save appends an immutable version in a Mongo transaction, audits the
  version change, and rejects stale `expectedVersion` values with 409.
- Forms accept only bounded, non-executable field definitions. The partner
  renderer validates required/type/select values before submitting the selected
  form version and values with the order request.
- Service and form changes are audited. No payment, tax calculation, order
  persistence, or plan-ID issuance is added here.

## Tests that protect this module

- `apps/api/test/catalogue.repository.test.ts`: permission checks, bounded list
  pagination, and controller-independent fail-closed repository methods.
- `apps/api/test/catalogue-migration.test.ts`: validators/indexes and
  non-destructive rollback behavior.
- `apps/api/test/catalogue.integration.test.ts`: real replica-set migration,
  service creation, audit, public redaction, stale form-write conflict, and
  partner/admin access (`MONGODB_TEST_URI` must target a test-only database).
- `packages/shared/src/catalogue.test.ts`: category/service/form contracts and
  dynamic submission validation.
- The web mock adapter tests exercise permissions, version conflicts, and the
  published partner form path; Playwright covers dynamic order form submission.

## Local Mongo acceptance

Verified 2026-12-01: `make up-dev` applied migration
`202612010023-service-catalogue.js`; the documented `make migrate-dev` target
then exited successfully with no migration work remaining. The focused real-
Mongo `catalogue.integration.test.ts` passed 1/1 against the local replica set
using a separate test-only database. The test covers service creation, public
price redaction, invalid fractional paise, immutable form versioning and stale
write rejection, partner/admin access, and audit records. No production
catalogue values were seeded or approved by this test.
