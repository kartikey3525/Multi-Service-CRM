# Catalogue module

## Purpose

Service categories, services, documents, and versioned forms.

## M6-01 catalogue import

`make catalogue` parses every YAML fixture under `ops/catalogue/`, validates
the shared import contract, and applies categories, services, form versions,
turnaround metadata, integer-paise prices, and GST basis points in one Mongo
transaction. The importer is idempotent: unchanged files do not create new
pricing or form revisions, while a changed form appends a version without
touching existing order snapshots. Imported services are always inactive and
re-import never changes activation or approval state. Invalid input names the
file and field and is rejected before the repository is called. The checked-in
`sample-utility.yaml` is a clearly marked fixture only; it is not a production
price or GST approval.

The command uses MongoDB as the system of record and does not use Redis. The
development Compose overlay mounts `ops/catalogue` read-only at the API
container's `/workspace/ops/catalogue` path.

## M6-02 synthetic GST registration

The authorized M6-02 slice keeps `apps/api/test/fixtures/synthetic-gst-registration.yaml`
outside the release directory. It is schema-validated test data only. The
review migration persists `needsReview: true` for imported synthetic services
and `published: false` on their form versions; activation and ordering remain
fail-closed until owner-approved service terms (OA-03) exist. Re-importing the
fixture preserves inactive state and does not create duplicate categories,
services, pricing records, or form versions.

Migration `202612140034-synthetic-gst-review.js` adds the review metadata
forward-only and preserves existing records. A separate test database must be
provisioned with an authorized test identity before claiming real-Mongo import
acceptance; the local application identity is intentionally not granted access
to arbitrary databases.

## M6-03 synthetic salaried ITR

`apps/api/test/fixtures/synthetic-salaried-itr.yaml` is a clearly marked
synthetic fixture outside `ops/catalogue/`. It verifies only catalogue schema,
documents/form metadata, integer-paise placeholder handling, inactive and
`needsReview` defaults, unpublished forms, idempotent re-import, and the OA-03
activation guard. It does not calculate income tax, interpret filing law, or
connect to an external filing service.

## M6-04 synthetic Udyam registration

`apps/api/test/fixtures/synthetic-udyam-registration.yaml` is a clearly marked
fixture outside `ops/catalogue/`. It verifies only the shared catalogue schema,
document/form metadata, integer-paise placeholder handling, inactive and
`needsReview` defaults, unpublished forms, idempotent re-import, and OA-03
activation refusal. It does not perform a government filing or assert legal
eligibility.

## M6-05 synthetic monthly accounting

`apps/api/test/fixtures/synthetic-monthly-accounting.yaml` is a clearly marked
fixture outside `ops/catalogue/`. It verifies only the shared catalogue schema,
document/form metadata, integer-paise placeholder handling, inactive and
`needsReview` defaults, unpublished forms, idempotent re-import, and OA-03
activation refusal. It does not perform bookkeeping calculations or assert
accounting/legal outcomes.

## M6-06 synthetic one-page website

`apps/api/test/fixtures/synthetic-one-page-website.yaml` is a clearly marked
fixture outside `ops/catalogue/`. It verifies only the shared catalogue schema,
document/form metadata, integer-paise placeholder handling, inactive and
`needsReview` defaults, unpublished forms, idempotent re-import, and OA-03
activation refusal. It does not deliver design work, hosting, or legal claims.

## M6-07 needs-review report

Incomplete or placeholder catalogue services are persisted with
`needsReview: true` and remain fail-closed: public, partner, and orderable
queries exclude them even if an accidental active/pricing/form state exists.
`GET /v1/admin/services/review` is an admin-only, bounded report using the
existing `services.manage` permission and returning only safe catalogue
metadata. Catalogue collections are global configuration, so the repository
documents the explicit global exception to `scopeToActor`; partner-owned order
data remains actor-scoped through the OrdersRepository. No production prices,
tax/legal, payment, or external integration behavior is introduced.

## M6-08 isolated category lifecycle

The isolated M6-08 integration fixture creates one synthetic order per
synthetic category and advances each order through the existing draft,
submission/hold, assignment, processing, and completion endpoints. It uses
synthetic approvals only inside a disposable test database; no release
catalogue or local application data is enabled. The workflow asserts integer-
paise snapshots, private output documents, settled holds, invoices,
immutable completion events, and idempotent draft replay. Existing billing,
commission, permission, and actor-scoping boundaries remain authoritative.

## API

- `GET /v1/services` and `GET /v1/services/categories` are public, active-only,
  integer-paise catalogue reads with bounded `page`/`pageSize` pagination.
- `GET /v1/services/:serviceId/form` requires a partner with `services.read`;
  inactive or unpriced services and services without an approved form are hidden.
- `GET/POST/PATCH /v1/admin/services` requires an administrator with
  `services.manage`. `GET /v1/admin/forms` and `GET /v1/admin/forms/:serviceId`
  require `services.read`; `PUT /v1/admin/forms/:serviceId` requires
  `services.manage` and an `expectedVersion` for optimistic concurrency.
- `GET/PUT /v1/admin/services/:serviceId/pricing` requires `services.read` /
  `services.manage`; `POST .../pricing/approve` and `POST
/v1/admin/services/:serviceId/forms/:version/approve` require
  `settings.manage`.

Controller -> `CatalogueService` -> `CatalogueRepository` is the only route to
the three global configuration collections: `service_categories`, `services`,
and `form_versions`. They are platform catalogue configuration, not partner-
owned records, so `scopeToActor` does not apply; management methods enforce the
admin kind and permission again in the repository. Partner-owned order data is
stored only through the OrdersRepository.

## Invariants

- Service prices and costs are safe integer paise; cost cannot exceed configured
  customer price. Public service reads omit internal cost.
- Service input defaults match the shared contract and Mongo model: an omitted
  description is stored as an empty string, and a null turnaround time remains
  unset. Unpriced services stay excluded from public and partner-orderable reads.
- An active service may remain unpriced in admin configuration; it is excluded
  from public/orderable catalogue and partner form reads until finance configures
  a price. Demo/test amounts are illustrative, not approved live bands.
- `service_pricing_settings` keeps revisioned integer-paise amount, basis-point
  rate, opaque tax-treatment code, effective-from timestamp, and approval
  metadata. New revisions default to unapproved; public/orderable reads require
  an approved, effective record. No tax calculation is implied by the metadata.
- Draft form versions may be saved on an unpriced service. Only a settings
  manager may approve an exact immutable version, and only after an effective
  pricing revision is approved.
- Each form save appends an immutable version in a Mongo transaction, audits the
  version change, and rejects stale `expectedVersion` values with 409.
- Forms accept only bounded, non-executable field definitions. The partner
  renderer and API validate required/type/select values and reject unknown keys
  against the exact approved form version.
- Service, pricing, and form-approval changes are audited. With no approved
  settings record, public reads hide the service and draft-order creation
  returns `SERVICE_NOT_ORDERABLE` without writing.
- No production price or tax policy is seeded. No payment, invoice, tax
  calculation, or plan-ID issuance is implemented here.

## Tests that protect this module

- `apps/api/test/catalogue.repository.test.ts`: permission checks, bounded list
  pagination, and controller-independent fail-closed repository methods.
- `apps/api/test/catalogue-migration.test.ts`: validators/indexes and
  non-destructive rollback behavior.
- `apps/api/test/catalogue.integration.test.ts`: real replica-set migration,
  service creation, audit, public redaction, stale form-write conflict, and
  partner/admin access (`MONGODB_TEST_URI` must target a test-only database).
  Public service-list coverage verifies active/priced visibility, deterministic
  key ordering within a category, bounded pagination, total counts, empty pages,
  and public cost redaction.
  Six category subtests cover public access/envelope, inactive filtering,
  deterministic sort, bounded pagination and empty pages, normalized idempotent
  creation through service management, and unauthorized-write denial.
  An unpriced-service integration case verifies that admins retain the null-price
  configuration while public catalogue and partner form reads keep it hidden.
- M5-05 integration covers default-closed pricing and form approval, permissioned
  approval/audit, transactional partner order snapshots and immutable events,
  idempotent replay/conflict, validation no-write behavior, 403/cross-partner
  isolation, and rollback after a synthetic event insert failure.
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

## M5-02 category acceptance

Verified 2026-12-01: all six category subtests in
`catalogue.integration.test.ts` passed against the local Mongo replica set.
The first run exposed a contract mismatch: the shared service schema permits an
empty default description and null turnaround time, but the Mongoose model
rejected both and returned 500. The model now stores the empty description and
accepts null turnaround time, matching the shared schema and Mongo validator.
API typecheck passed. This task adds no category CRUD lifecycle, production
price, order persistence, payment, or form-approval rule.

## M5-03 unpriced service guard

Verified 2026-12-01: the real-Mongo integration test creates an active service
with `basePricePaise: null`, confirms an admin can still inspect that
configuration, publishes a form version, and verifies the public catalogue
omits the service and the partner form route returns 404. The existing API
filters already enforce this behavior; the task closes the missing acceptance
test gap without adding a price, order endpoint, or form lifecycle rule.

## M5-04 public service catalogue acceptance

Added a real-Mongo API subtest for the public service-list contract: active and
priced visibility, key ordering within a category, page-size limits, stable
pagination and totals, empty out-of-range pages, and omission of internal cost.
The existing repository filters and ordering implement the expected behavior.
The integration test was not run against Mongo in this environment because
Docker access was denied and `MONGODB_TEST_URI` was unavailable; see
`docs/STATUS.md`.

## M5-05 default-closed service pricing and partner draft orders

Pricing and form publication use approved settings rather than invented live
values. New service pricing revisions stay unapproved until a settings manager
approves integer-paise values and opaque tax metadata. Partner order drafts
snapshot an effective approved service/form version, remain unpriced
(`totalPaise: null`), and append an immutable event in the same transaction.
The catalogue is global configuration; order reads and idempotency checks use
`scopeToActor` in the OrdersRepository. No payment, wallet hold, tax calculation,
invoice, or customer record creation occurs in this slice. See
`docs/QUESTIONS.md` item 47 and `docs/STATUS.md` for the delegated design and
fresh local verification.
