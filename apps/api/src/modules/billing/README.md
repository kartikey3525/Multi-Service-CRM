# Billing module

## Purpose

Plans, quotes, invoices, and payment records.

## Public functions

Defined by the module service and controller APIs documented in `docs/API.md`.

## Invariants

`plans`, `invoices`, `payments`, and `number_sequences` are defined by M3-01. Invoice lines are embedded in `invoices.lines`. All monetary values are validated as safe integer paise through the shared `Money` helper and Mongoose validators. Invoice reads and payment reads apply `scopeToActor`; the repository checks the specific permission before querying. Admin-wide reads use an explicit permission-checked bypass.

`InvoiceNumberService` uses the India Standard Time April-to-March financial year and formats numbers as `YYYY-YY/000001`. Sequence row initialization is idempotent. The increment uses `findOneAndUpdate` inside the same MongoDB transaction that inserts the issued invoice, so a failed invoice insert rolls the number back. The unique `(financialYear, number)` index is the final duplicate guard. Payments carry a denormalized `partnerId` so their repository reads can apply the same hierarchy scope.

## M3-02 payment status flow

- `GET /v1/billing/invoices` and `GET /v1/billing/invoices/:invoiceId` return invoice status through `InvoiceRepository`; partner access is restricted by `scopeToActor`.
- `GET /v1/billing/payments?invoiceId=:invoiceId` returns payment status through the same repository and partner scope. The internal normalized reference key is never returned.
- `POST /v1/admin/billing/invoices/:invoiceId/payments` is restricted to admins with `payments.record` (granted to Finance and Super administrator). It records one complete off-platform payment only for an issued plan invoice. The amount must match the invoice total in integer paise; partial payments are not supported.
- The transaction inserts the payment, marks the invoice paid, and appends its audit event. The submitted reference is trimmed for storage and keyed by its uppercase form. A unique index on `referenceKey` rejects duplicate references across methods and concurrent requests. Optional proof metadata must be a private object key, never a public URL.

The local development Mongo service uses MongoDB 8.3 to remain compatible with the preserved local data volume's FCV 8.3. MongoDB is the only database; Redis remains limited to sessions and queues.

## Tests that protect this module

`invoice-numbering.test.ts` checks FY boundaries. `invoice.repository.test.ts` checks permission denial and partner subtree filter construction. `payment-input.test.ts`, `payment-permission.test.ts`, `billing-models.test.ts`, and `payment-reference-migration.test.ts` cover input rules, permission rejection, unique key shape, and migration backfill/collision detection. `payment-recording.integration.test.ts` exercises real Mongo-backed payment recording, audit writes, payment status, duplicate and concurrent reference rejection, role denial, and partner/downline isolation against a throwaway MongoDB replica set. It requires `MONGODB_TEST_URI`; it was run directly inside the existing local API container. The broader `health.integration.test.ts` API readiness case remains blocked by the local storage container's DNS/startup issue.

M3-01 local acceptance passed 2026-11-27: migration `202611260010-plans-invoices-payments.js` was already applied; `make migrate-dev` completed; the parallel replica-set integration case passed with 30 unique consecutive invoice numbers and invoice/payment isolation. The broader API readiness integration was blocked by the unrelated restarting local storage service; see `docs/STATUS.md`.

M3-02 off-platform payment recording passed focused local Mongo acceptance on 2026-11-27. Migration `202611270011-normalized-payment-references.js` is recorded in `migration_changelog`; the global unique `payments_reference_key_unique` index is present, with zero existing payments requiring key backfill. The focused real-Mongo endpoint test passed 1/1, including atomic invoice status/audit, normalized duplicate and concurrency rejection, role checks, and partner subtree isolation. API unit tests passed 23 with 3 Mongo-only integration tests skipped on the host; API lint, typecheck, build, and migration syntax checks passed. The full `make api-test` remains blocked by the separate API readiness integration's unresolved `storage` hostname. The owner-defined scope and exclusions are recorded in `docs/QUESTIONS.md` item 20.
