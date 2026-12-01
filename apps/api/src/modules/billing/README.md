# Billing module

## Purpose

Plans, quotes, invoices, and payment records.

## Public functions

Defined by the module service and controller APIs documented in `docs/API.md`.

## Invariants

`plans`, `invoices`, `payments`, and `number_sequences` are defined by M3-01. Invoice lines are embedded in `invoices.lines`. All monetary values are validated as safe integer paise through the shared `Money` helper and Mongoose validators. Invoice reads and payment reads apply `scopeToActor`; the repository checks the specific permission before querying. Admin-wide reads use an explicit permission-checked bypass.

`InvoiceNumberService` uses the India Standard Time April-to-March financial year and formats numbers as `YYYY-YY/000001`. Sequence row initialization is idempotent. The increment uses `findOneAndUpdate` inside the same MongoDB transaction that inserts the issued invoice, so a failed invoice insert rolls the number back. The unique `(financialYear, number)` index is the final duplicate guard. Payments carry a denormalized `partnerId` so their repository reads can apply the same hierarchy scope.

## M3-03 plan invoice lifecycle

- `POST /v1/admin/billing/invoices/:invoiceId/issue` issues an existing draft plan invoice. The transaction allocates the next financial-year sequence value, replaces its provisional number, changes status to `issued`, and appends an audit record.
- `POST /v1/admin/billing/invoices/:invoiceId/void` voids a draft or issued plan invoice and writes before/after status to the audit log in the same transaction. An issued number remains consumed.
- Both operations require an administrator with `invoices.issue`. Only plan invoices are in this slice. Draft and issued may be voided; only draft may be issued; issued-to-paid remains exclusively in M3-02's payment transaction; paid and void are terminal.
- No plan pricing/GST calculation, draft creation/editing, new collection, or migration is part of this slice. Existing stored lines and totals are retained. Invoice reads continue to use the repository's actor scope.

## M3-02 payment status flow

- `GET /v1/billing/invoices` and `GET /v1/billing/invoices/:invoiceId` return invoice status through `InvoiceRepository`; partner access is restricted by `scopeToActor`.
- `GET /v1/billing/payments?invoiceId=:invoiceId` returns payment status through the same repository and partner scope. The internal normalized reference key is never returned.
- `POST /v1/admin/billing/invoices/:invoiceId/payments` is restricted to admins with `payments.record` (granted to Finance and Super administrator). It records one complete off-platform payment only for an issued plan invoice. The amount must match the invoice total in integer paise; partial payments are not supported.
- The transaction inserts the payment, marks the invoice paid, and appends its audit event. The submitted reference is trimmed for storage and keyed by its uppercase form. A unique index on `referenceKey` rejects duplicate references across methods and concurrent requests. Optional proof metadata must be a private object key, never a public URL.
- M3-07 extends that same transaction: after payment, the invoice's partner must be `pending_payment` or already `active`; a pending partner changes to `active` with `activatedAt` set and a `partner.activated` audit event. A suspended, closed, or missing partner makes the payment transaction fail and roll back. Replayed payment submissions are rejected by the paid invoice state and do not repeat activation.

## M3-04 invoice summary

- `GET /v1/billing/invoices/summary` returns an all-time count and nominal total in integer paise, overall and grouped by `draft`, `issued`, `paid`, and `void`. The response currency is always `INR`; empty statuses return zero-valued buckets, and the shared Zod contract verifies that bucket totals reconcile with the overall totals.
- `InvoiceRepository.summarizeInvoices` runs one Mongo aggregation. Partner queries use the actor hierarchy from `scopeToActor(actor, ..., 'partnerId')` and convert the resulting string IDs to Mongo ObjectIds because aggregation pipelines do not apply Mongoose query casting; administrator-wide aggregation uses the named `invoices.read`-guarded bypass. The controller and repository both require `invoices.read`.
- This is an invoice-total summary, not collected cash, recognized revenue, an outstanding balance, or payment aggregation. It has no date filter and does not convert currencies. No migration or UI integration is required for this slice.

## M3-05 supported payment methods

- Manual off-platform invoice payments accept only the shared canonical values `bank_transfer`, `upi`, and `cheque`. The API returns and persists those identifiers without alias conversion.
- Unsupported or noncanonical values are rejected before the payment transaction starts, so the invoice status, payment collection, and audit trail remain unchanged.
- Historical payment method strings remain readable; this validation applies to new recordings. The method list is a small initial set and can be extended with an explicit follow-up decision. No migration, UI change, or gateway integration is included.

## M3-06 plan catalogue and quote preview

- `GET /v1/billing/plans` lists active configured plans, and `POST /v1/billing/plans/:planId/quote` returns a transient quote. Both require `plans.read`; the shared permission guard rejects lower roles, and the repository repeats the permission check before querying.
- Plans are global configuration records rather than partner-owned business records, so the plan repository does not apply `scopeToActor` to the plan collection. It returns only the active catalog projection and never reads partner or customer data. This global catalog exception is recorded in `docs/QUESTIONS.md` item 24.
- Quote input is a non-negative safe integer amount in paise. The service enforces the configured plan's inclusive `priceMinPaise`/`priceMaxPaise` band and computes GST using stored `gstRateBp` and the shared `Money.percent` half-up calculation. The response contains amount, total GST, total, and `INR`; it does not classify GST components.
- Quotes are read-only previews: they create no invoice, payment, activation, reservation, or database record. No migration or new collection was required. No plan prices or tax treatment were inferred beyond configured plan data and existing shared rounding behavior.

## M3-08 plan invoice draft on application approval

- Application approval requires an active configured plan matching the requested partner tier and a reviewer-selected integer-paise amount inside its stored band.
- In the same Mongo transaction that provisions the pending-payment partner, owner account, hierarchy, invite/outbox item, application decision, and audit event, `PlanApplicationInvoiceService` snapshots the plan name/rate and selected subtotal into one draft plan invoice. GST uses the configured basis-point rate and shared half-up `Money` calculation.
- Drafts use an application-derived provisional number and do not consume the financial-year sequence or set `issuedAt`; the existing M3-03 finance issue action assigns the final gapless number. A sparse unique application reference prevents duplicate originating invoices. Migration `202611280012-application-plan-invoice.js` adds that index.
- The catalog is global configuration; this flow permits its read through `applications.review`. Invoice creation uses an explicit, permission-checked admin bypass for the newly provisioned partner/application linkage. No partner/customer data is queried outside repositories.
- Since the public application currently records tier but not plan/amount, the reviewer selects the active plan and amount during approval. Payment instructions, wallet creation, plan-ID allocation, welcome-email changes, and UI switching are outside M3-08.

The local development Mongo service uses MongoDB 8.3 to remain compatible with the preserved local data volume's FCV 8.3. MongoDB is the only database; Redis remains limited to sessions and queues.

## M4-01 wallet initialization on plan-payment activation

- On the first successful full plan-invoice payment that changes a linked partner from `pending_payment` to `active`, `PaymentService` asks `WalletRepository` to upsert one wallet in the same Mongo transaction. The wallet is initialized with zero available/held integer paise, `INR`, and active status; a `wallet.initialized` audit event is written in that transaction.
- The unique `wallets.partnerId` index prevents duplicate wallets. The transaction rollback path leaves no wallet if partner activation or later transaction work fails. Replays of a paid invoice are rejected before provisioning.
- Provisioning is a named admin-only bypass requiring `payments.record`; repository filters still pass through `scopeToActor`. Partner reads require `wallet.read` and use `scopeToActor` over the partner subtree. `wallets` live in the primary `crm` database, not `crm_immutable`; no ledger record is inserted and no funds move.
- Migration `202611290014-partner-wallets.js` creates the validated `wallets` collection and unique partner index without modifying prior migrations. It is additive and preserves existing data.
- The feature stops at wallet initialization. Ledger debits/credits, top-up posting, adjustment, reconciliation, plan-ID issuance, and live API wallet screens are outside this slice. The mock partner wallet now distinguishes available and held amounts, and the admin top-up queue adds review summaries while preserving its existing demo actions.

## Tests that protect this module

`invoice-numbering.test.ts` checks FY boundaries. `invoice-lifecycle.test.ts` checks allowed transitions. `invoice.repository.test.ts` checks permission denial and partner subtree filter construction. `invoice-summary.test.ts` checks INR, integer paise, all status buckets, and reconciliation. Shared `payment-method.test.ts` and API `payment-input.test.ts` check the canonical payment method allowlist; `payment-permission.test.ts`, `billing-models.test.ts`, and `payment-reference-migration.test.ts` cover permission rejection, the persisted enum/index shape, and migration backfill/collision detection. Shared `plan-quote.test.ts` checks safe paise input, INR/reconciled quote output, and catalog band validation; API `plan-quote.service.test.ts` checks inclusive bounds, half-up GST, inactive plans, invalid amounts, overflow, and permission enforcement. `application-plan-invoice.test.ts` checks configured tier/band validation, integer-paise/GST draft snapshots, session propagation, and permission denial; `application-invoice-migration.test.ts` checks the sparse unique application index. `application-plan-invoice.integration.test.ts` verifies approval-to-draft invoice provisioning against a throwaway Mongo replica set. It passed 1/1 locally on 2026-11-28 after migration `202611280012-application-plan-invoice.js` was applied; inspection with the restricted runtime role confirmed the sparse unique `invoices_application_unique` index. The existing `health.integration.test.ts` readiness integration still fails with `getaddrinfo ENOTFOUND storage` because the local Compose storage service is restarting; keep that unrelated readiness failure distinct from focused billing acceptance. `payment-recording.integration.test.ts` exercises real Mongo-backed plan catalog/quote reads, lower-role 403s, inactive/out-of-band rejection, quote no-write behavior, invoice issue/void, payment recording and supported method persistence/rejection, payment-triggered partner activation and rollback/idempotency, summary aggregation using a real partner membership, transactional audit/status changes, consecutive parallel issuance, duplicate and concurrent payment-reference rejection, role denial, and partner/downline isolation against a throwaway MongoDB replica set.

M3-01 local acceptance passed 2026-11-27: migration `202611260010-plans-invoices-payments.js` was already applied; `make migrate-dev` completed; the parallel replica-set integration case passed with 30 unique consecutive invoice numbers and invoice/payment isolation. The broader API readiness integration was blocked by the unrelated restarting local storage service; see `docs/STATUS.md`.

M3-02 off-platform payment recording passed focused local Mongo acceptance on 2026-11-27. Migration `202611270011-normalized-payment-references.js` is recorded in `migration_changelog`; the global unique `payments_reference_key_unique` index is present, with zero existing payments requiring key backfill. The focused real-Mongo endpoint test passed 1/1, including atomic invoice status/audit, normalized duplicate and concurrency rejection, role checks, and partner subtree isolation. API unit tests passed 23 with 3 Mongo-only integration tests skipped on the host; API lint, typecheck, build, and migration syntax checks passed. The full `make api-test` remains blocked by the separate API readiness integration's unresolved `storage` hostname. The owner-defined scope and exclusions are recorded in `docs/QUESTIONS.md` item 20.

M3-03's agent-proposed, pending-owner-confirmation slice implements existing plan invoice draft/issued/paid/void lifecycle boundaries. Existing draft invoices can be issued with the current gapless FY sequence; draft or issued plan invoices can be voided; paid and void are terminal. Each transition and its audit entry are transactional, and all persistence goes through `InvoiceRepository`. No migration was required. The local Mongo-backed billing workflow integration passed 1/1 after these changes. See `docs/QUESTIONS.md` item 21 and `docs/STATUS.md` for evidence and assumptions.

## M3-09 admin plan catalog management

- `GET /v1/admin/billing/plans`, `POST /v1/admin/billing/plans`, and `PATCH /v1/admin/billing/plans/:planId` require an administrator with `plans.manage`. The repository repeats that permission check before accessing `plans`.
- Plans are globally shared configuration, not partner-owned data. `PlanRepository` intentionally does not call `scopeToActor` for this collection; this exception is limited to the global plan catalog, and management routes do not query partner records.
- Create/update payloads use strict shared Zod schemas. Keys are trimmed and lowercased, money fields and quotas are safe integer paise, GST rates are safe integer basis points, and the configured minimum cannot exceed the maximum. Duplicate normalized keys return 409. Updates validate the complete merged plan state.
- Successful create, edit, and deactivation mutations and their audit events are committed in one Mongo transaction. Deactivation sets `active=false`; no hard-delete route exists. Existing invoices retain their embedded name/amount/GST line snapshots when the global plan changes.
- `plan-management.integration.test.ts` verifies role guards, create/edit/deactivate, duplicate and malformed input rejection, audit entries, active catalog/quote behavior, and invoice snapshot stability against a throwaway Mongo replica-set database. No migration was required because the existing unique plan-key index covers normalized keys.

## M3-10 issued-invoice payment instructions

- `GET` and `PUT /v1/admin/billing/payment-instructions` require an administrator with `invoices.issue`. Shared validation requires a beneficiary name, bank, account number, IFSC, and UPI VPA. Invalid or extra fields are rejected. Updating settings is transactional and audited; audit snapshots expose only the account's last four digits.
- The payment-instruction record in `billing_settings` is global configuration, so it is not partner-scoped. The repository repeats the permission check. Invoice recipient lookup stays in `PartnersRepository` and uses `scopeToActor` with the finance permission guard.
- A plan invoice cannot be issued until instructions are configured. On issue, final invoice numbering, status transition, audit event, and one `plan_invoice_payment_instructions` email outbox row commit in the same Mongo transaction. If the transaction fails, none of those writes persist. Email variables include the invoice number, total integer paise, beneficiary/bank/account/IFSC/UPI values, and partner business name.
- The worker renders this message as plain text and formats INR directly from integer paise without floating point. No gateway, partial-payment behavior, price/GST policy, customer-facing UI, or external package was added.
- Migration `202611290013-billing-payment-instructions.js` creates a strict Mongo validator for the global settings collection. The migration is additive and its rollback removes only the validator, preserving configured instructions.
- `billing-settings-migration.test.ts` checks the collection validator; shared payment-instruction tests cover normalization and strict validation; `payment-instructions-email.test.ts` covers text output and exact integer-paise formatting. `payment-recording.integration.test.ts` covers admin roles, invalid settings, no-config invoice rollback/no sequence consumption, configured issue/outbox/audit, duplicate issue, and the existing billing workflow against Mongo. On 2026-11-28, `make check` passed all five Mongo integrations and the authorization probe; details and local service status are in `docs/STATUS.md`.

## M3-11 post-payment partner welcome email

- The first successful plan payment queues a plain-text `partner_welcome` message in the same Mongo transaction that marks the invoice paid, activates the partner, and writes the activation audit record. The message uses the partner contact already stored on the scoped partner record and links to `/login` using `APP_BASE_URL`.
- `PartnersRepository.findActivationEmailContact` performs the partner lookup through `scopeToActor` and checks the admin payment-recording permission. `EmailOutboxRepository` owns the global email queue insert and repeats the same permission check; `email_outbox` is a global system queue, not partner-owned data. The existing application invitation continues to provide the password-setup link; the welcome email carries no credential or token.
- Failed payment/activation transactions roll back the queued welcome message. A replay cannot create a second welcome message because the invoice is already paid and payment reference uniqueness remains enforced.
- `payment-instructions-email.test.ts` verifies the welcome renderer, link, and absence of credentials. `payment-recording.integration.test.ts` verifies one welcome outbox record after activation, its recipient/name/login URL, no duplicate after replay, and no extra message after a rejected payment. No migration is needed; the existing outbox collection and validator accept this template.
- Plan-ID issuance remains unimplemented because the meaning/cadence of `idQuota` needs an owner decision (see `docs/QUESTIONS.md` item 11); wallet creation belongs to B4. This slice adds no quota behavior, UI, gateway, tax/legal rule, or dependency.

## M3-12 full application-to-login acceptance

- The real-Mongo `health.integration.test.ts` acceptance path now follows the plan invoice created by application approval instead of issuing an unrelated fixture invoice. It verifies the invoice's draft plan snapshots, finance payment-instruction configuration, authorized issue/final FY numbering, exactly one instruction outbox message, full payment, partner activation, and one welcome outbox message.
- The same scenario consumes the application's existing password-setup invitation, sets a password, signs in, and verifies `/auth/me` returns the active partner. This is acceptance coverage for existing behavior; it adds no billing endpoint, migration, runtime behavior, external mail delivery, or dependency.
- The test's partner remains a real `Partner`/`PartnerUser` record, and the activation contact read stays inside the scoped `PartnersRepository`; payment and invoice reads continue through their scoped repositories. Use only synthetic test instructions/references and the isolated integration database.
- Plan-ID allocation remains excluded because quota meaning/cadence is unresolved in `docs/QUESTIONS.md` item 11. Wallet provisioning belongs to B4. The proposed M3-12 acceptance scope is recorded in item 30 pending owner confirmation.

## M3-13 plan-ID entitlement status

- Application approval creates a unique entitlement snapshot in the same Mongo transaction as partner provisioning and the draft plan invoice. It stores the partner, application, invoice, plan, and the plan's current `idQuota` value without interpreting that value.
- The successful invoice-payment transaction changes the linked entitlement from `awaiting_payment` to `policy_required` and audits the status change. An entitlement failure aborts the payment, invoice-paid transition, partner activation, wallet initialization, and related transactional records together.
- `GET /v1/billing/plan-id-entitlements` is partner-only and requires `invoices.read`. The repository scopes every query with `scopeToActor`; the response omits `partnerId` and returns status/snapshot metadata only. The profile UI includes loading, empty, error/retry, and status states.
- Migration `202611300022-plan-id-entitlements.js` adds the validated collection and unique invoice/application plus partner/status indexes. Its rollback preserves records and removes only these indexes and the validator.
- Quota values are not allocation instructions. Null, zero, and positive snapshots remain `policy_required` after payment until an owner-approved policy defines meaning and cadence; no IDs are issued by this slice. See `docs/QUESTIONS.md` items 11 and 43.
- The public plan catalogue labels `idQuota` as a configured quota snapshot and states that allocation is pending and no IDs are issued. The partner profile uses the same default-closed explanation. This is a disclosure only; the value and policy are unchanged.
- `plan-id-allocation.test.ts`, `plan-id-entitlement-migration.test.ts`, `application-plan-invoice.integration.test.ts`, and `health.integration.test.ts` cover policy defaults, validation, permissions, application transaction, payment rollback, partner isolation, response redaction, and login-flow status. The profile browser checks live/mocked status, error/retry, empty state, and responsive widths.
