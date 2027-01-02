# Phase 1 End-to-End Delivery Plan

This document turns the supplied **Multi-Service Franchise CRM Product & Engineering Roadmap** (44-page PDF, 23 Nov 2026) into an executable completion plan for this repository.

It is a delivery plan, not a claim that the current deployment is production-ready. Status is based on the current `HEAD`, `docs/ROADMAP.md`, `docs/STATUS.md`, `docs/PROGRESS.md`, `docs/MOCK_VS_REAL.md`, route/controller code, and recorded test evidence.

## 1. Phase 1 contract

Phase 1 means all Release 1 scope in PDF sections 1.1-1.2 and 4-12:

- Public site, partner portal, admin portal, customer order-status page.
- Identity, 2FA, roles, permissions, audit, partner onboarding and KYC.
- Plans, GST invoices, manual payments, activation, wallet, append-only ledger.
- Catalogue, configurable forms, customers, orders, holds, SLA/query workflow, refunds and documents.
- CRM, leads, reminders, recurring services, commissions, payouts and TDS settings.
- Support, notifications, reports, content/learning and settings.
- Partner tools: income calculator, invoice builder, lead pages and team management.
- Security, performance, backups/restore, observability, runbooks, UAT and go-live.

The following remain deliberately outside Phase 1: online payments, SMS/WhatsApp, automatic GST filing/e-invoice/e-way bill, PAN/DSC issuing, bill payments, AEPS, insurance, loans/cards/investments, travel/IRCTC, government identity/licence services, automatic KYC/e-sign and native apps. They remain disabled adapters or manual workflows until separately approved.

## 2. Current baseline

| Area                               | Current assessment                                                    | Evidence / remaining gate                                                                          |
| ---------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Foundation and identity (M0-M1/B1) | Implemented locally; staging/production proof still required          | `docs/ROADMAP.md`, API/web tests; staging gate evidence required                                   |
| Partners and KYC (M2/B2)           | Implemented bounded subset                                            | Invite quotas, expiry reminders and real 2FA reset remain open/deferred                            |
| Plans and billing (M3/B3)          | Implemented locally                                                   | Confirm PDF generation/storage, activation and staging flow with seeded data                       |
| Wallet and ledger (M4/B4)          | Implemented and reviewed under recorded delegation                    | Gate B recorded; rerun disposable real-Mongo evidence before release                               |
| Catalogue and orders (M5/B6)       | Core engineering slices implemented; order UI/API is still mixed      | Finish real order money/document flow, refund, notifications, signed downloads, Gate C open checks |
| Service setup (M6)                 | Not complete                                                          | Catalogue YAML, owner-approved prices, all forms/documents/TATs and category E2E                   |
| CRM/leads (M7/B7)                  | Bounded slices implemented                                            | Real CSV/runtime/reminder evidence and staff-scope proof remain                                    |
| Commissions/payouts (M8/B8)        | Partial                                                               | M8-07 owner review is still open; real-Mongo and payout release evidence required                  |
| Support/reports/content (M9/B9)    | Implemented slices; Gate D recorded                                   | Reconcile every dashboard/report against real API data and finish remaining evidence               |
| Partner tools/release (M10/B10)    | M10-01 through M10-12 have local slices/checklists, not release proof | Real API/browser checks, security, UAT, backups, TLS, Atlas and cut-over remain                    |
| Production readiness (C1-C5)       | Open                                                                  | No production claim until each checklist item has evidence and owner sign-off                      |

Important current limitation: `docs/MOCK_VS_REAL.md` records mixed/mock actions in partner orders, partner team, lead-page builder, some commission/payout shapes and admin workspace actions. API mode must not silently fall back to demo data.

## 3. Route-by-route completion target

### Public and authentication

| Routes                                              | Required finished behavior                                                       | Completion proof                                                       |
| --------------------------------------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `/`, `/plans`, `/services`                          | Settings/content-backed public pages; only approved active services/plans shown  | API/browser load, mobile widths, unpublished content test              |
| `/apply`, `/apply/status`, `/apply/verify`          | Validated application, private uploads, email verification and safe status       | Real HTTP flow through approval boundary, file isolation, email outbox |
| `/login`, `/admin/login`, `/2fa/*`, password routes | Separate cookies/interfaces; admin 2FA mandatory; lockout and reset              | Permission, lockout, reset-mail and browser tests                      |
| `/income-calculator`                                | Published-rule estimate with managed disclaimer; no promise of earnings          | Rule fixture, disclaimer and responsive browser test                   |
| `/status/[token]`                                   | Expiring hashed token shows only the selected order and permitted outputs        | Leakage/isolation/expiry tests                                         |
| `/terms`, `/privacy`, `/refunds`                    | Owner-approved text, settings/content-backed and visible before release          | Legal-content approval recorded                                        |
| `/p/[slug]`                                         | Published lead page, consent, honeypot discard, rate limit and partner isolation | Real API test and browser test                                         |

### Partner portal

| Routes                                                           | Required finished behavior                                                                                              | Current gap to close                                                                          |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `/partner`, `/partner/notices`                                   | Real dashboard totals, notices, loading/empty/error states                                                              | Replace remaining mock widgets and reconcile totals                                           |
| `/partner/wallet`                                                | Balance, held/available, top-up proof, scoped ledger, filters, CSV/PDF                                                  | Verify PDF/export and real browser flow                                                       |
| `/partner/orders/new`, `/partner/orders`, `/partner/orders/[id]` | Draft autosave, customer/form/documents, GST-inclusive fee snapshot, hold, timeline, query, completion/rejection/refund | Wire every action to real endpoint; no stale `/v1/orders` calls; signed private document URLs |
| `/partner/customers`                                             | CRUD, duplicate warnings, history, notes, reminders, CSV import/export                                                  | Finish real import runtime and history/reminder proof                                         |
| `/partner/leads`                                                 | Pipeline, activities, follow-ups, conversion and staff scope                                                            | Complete real API wiring and reminder worker proof                                            |
| `/partner/commissions`, `/partner/payouts`                       | Commission statements, downline rules where allowed, payout request and history                                         | Reconcile response shapes; complete M8 review/evidence                                        |
| `/partner/network`                                               | Hierarchy and performance scoped to downline                                                                            | Real API/browser isolation proof                                                              |
| `/partner/team`                                                  | Invite, duplicate handling, permission subset, disable, disabled-user block, owner protection                           | Replace any mock fallback; real HTTP/browser proof                                            |
| `/partner/support`, `/partner/tickets`                           | Ticket create/list/detail/messages and notifications                                                                    | Confirm route aliases and real notification behavior                                          |
| `/partner/learn`                                                 | Published lessons, progress, quizzes/certificate and marketing files                                                    | Complete missing quiz/file/progress behavior or document explicit deferral                    |
| `/partner/tools/invoice`                                         | Client/line/GST/numbering/PDF/history for partner's own clients                                                         | Complete PDF storage/download and concurrency evidence                                        |
| `/partner/tools/lead-pages`                                      | Builder, preview, publish/unpublish, fields and public submission                                                       | Build missing builder API/UI; keep public route isolated                                      |
| `/partner/profile`, `/partner/services`                          | Profile/KYC/bank/2FA/password and visible service catalogue                                                             | Confirm encrypted fields, expiry reminders and API mode                                       |

### Admin portal

| Routes                                                            | Required finished behavior                                                                               | Current gap to close                                              |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `/admin`, `/admin/reports`                                        | Real operational dashboard and 12 report keys with date filters/drill-down/CSV                           | Reconcile every total to Mongo/ledger and meet performance target |
| `/admin/applications`, `/admin/partners`                          | KYC review, document viewer, approve/reject/info, tree, suspend/reactivate, invite/seat rules, 2FA reset | Finish deferred invite/reminder/reset slices and real tests       |
| `/admin/users`, `/admin/roles`, `/admin/audit`                    | Staff CRUD/roles, permission bundles, immutable searchable audit                                         | Verify every admin mutation before/after audit                    |
| `/admin/plans`, `/admin/services`, `/admin/forms`                 | CRUD, pricing/GST/TAT/visibility, form versioning/publish/preview                                        | Catalogue import and owner-review blocking are release gates      |
| `/admin/orders`                                                   | Queue, assign/round-robin, SLA, query, private input/output docs, complete/reject/cancel/refund          | Fix all stale action URLs and complete real workflow              |
| `/admin/wallet-requests`, `/admin/wallet/topups`, `/admin/ledger` | Approve/reject once, adjustments with reason, scoped explorer, reconciliation and exports                | Real API/browser and reconciliation evidence                      |
| `/admin/commissions`, `/admin/payouts`                            | Rule editor/preview, batch selection, TDS, CSV, mark paid once, ledger payout and notifications          | M8-07 owner review and all money-path evidence required           |
| `/admin/tickets`, `/admin/content`, `/admin/settings`             | Support queue/messages/SLA, lessons/files/announcements, company/GST/bank/templates/SLA settings         | Finish real API wiring and owner-approved content/settings        |

## 4. Ordered implementation sequence

Every item below is one small task/commit. For each endpoint: write unit and HTTP tests first, test lower-role `403`, test cross-partner isolation, test invalid input, update the module README and `docs/PROGRESS.md`, then run lint, typecheck, focused tests and the applicable Compose/browser test.

### Step 0 - establish the release baseline

1. Freeze `docs/PHASE1_END_TO_END_DELIVERY_PLAN.md`, `SPEC.md`, route inventory and `MOCK_VS_REAL.md` as the release checklist.
2. Make `make up-dev`, migrations, seed and health smoke deterministic on a clean clone.
3. Add a CI matrix for API unit/integration, web tests, build, Compose smoke and Playwright.
4. Add an API-mode guard that fails a screen when a required endpoint is absent instead of using demo data.

### Step 1 - close M0-M4 release evidence

1. Re-run identity, permission, audit, lockout, reset and 2FA flows on disposable Mongo/Redis.
2. Finish B2 deferred invite quotas, KYC expiry worker and real 2FA reset, or record an owner-approved deferral.
3. Verify plan invoice numbering, GST split, PDF, payment idempotency and activation exactly once.
4. Verify wallet/ledger concurrency, immutable collections, top-up approval, adjustment audit, reconciliation and exports.
5. Run Gate A and Gate B demo scripts; do not mark them production-ready from unit tests alone.

### Step 2 - finish M5 order lifecycle and money safety

1. Complete customer CRUD/duplicate warning and dynamic form renderer/validator parity.
2. Wire the new-order wizard to real draft, autosave, customer, document and price-summary APIs.
3. At submit, validate the approved service/form, resolve explicit GST identities, snapshot taxable price/rate/states/tax/total, reserve the GST-inclusive total and write one immutable event.
4. Prove insufficient balance, double submit, concurrent submit, reject/cancel release once, completion settle once, commission on GST-exclusive price, invoice total equal to debit and refund reversal/credit note.
5. Add private order document upload/list/download through short-lived permission-checked URLs; never return public storage URLs.
6. Finish admin assignment, SLA pause/resume, query documents, required output documents and customer status-link privacy.
7. Add order notifications and editable templates, then run the full M5 E2E flow.
8. Close Gate C only after every SPEC section 5.3 transition and every real-Mongo isolation test passes.

### Step 3 - finish M6 service setup

1. Create `ops/catalogue/*.yaml` entries for every service group in PDF section 1.2.
2. Include category, form schema, required documents/checklist, price, GST rate and turnaround.
3. Make import idempotent and mark missing owner inputs `needs_review`; prevent ordering while flagged.
4. Run one creation-to-completion order per category; record unavailable/adapter services as inactive coming soon.

### Step 4 - finish M7 CRM

1. Add customer history, notes, multiple businesses/GSTINs and 5,000-row import preview/error report/export.
2. Complete lead pipeline, activities, staff owner, conversion idempotency and partner isolation.
3. Complete reminder worker, due-once semantics, calendar and recurring-service next-order/reminder offer.
4. Add real dashboard funnel/due widgets and restricted staff tests.

### Step 5 - finish M8 money path

1. Finish commission rule admin/preview and at least 20 resolution cases.
2. Verify completion credits partner/uplines transactionally and refund reverses exactly once.
3. Finish partner statements/PDF/downline views.
4. Finish payout request eligibility (minimum, 2FA, PAN, bank) and isolation.
5. Resolve the M8-07 owner review before changing TDS behavior; keep TDS off by default.
6. Finish batch concurrency, whole-basis TDS calculation, CSV export, paid idempotency, ledger payout entries and notifications.
7. Add annual partner summary export and complete the accountant questions in `docs/QUESTIONS.md`.

### Step 6 - finish M9 operations

1. Complete ticket attachments, assignment, SLA, messages, notifications and partner isolation.
2. Complete notification bell/unread/read/preferences and worker delivery retries.
3. Implement all report keys with date filters, drill-down, CSV and reconciliation fixtures.
4. Replace admin/partner dashboard mocks with real data and prove seeded 50,000-order performance.
5. Complete content CRUD, audiences, lessons, quizzes, progress, certificate and marketing files.
6. Complete company/GST/bank/invoice prefix/template/SLA settings with audit and validation.
7. Run Gate D with a live demo and evidence bundle.

### Step 7 - finish M10 tools and public release

1. Complete income calculator from published rules and managed disclaimer.
2. Complete partner invoice builder, GST split, numbering, PDF, private storage and history.
3. Complete lead-page builder/public pages/rate limit/honeypot/consent.
4. Complete team invite, duplicate, disable, disabled-user block, owner protection, permission subset and audit.
5. Make public pages/legal content settings-driven and owner-approved.
6. Finish security hardening: rate limits, CSRF, headers including CSP/HSTS, upload type/size checks, scanning hook, secret-safe logs, dependency audit, OWASP checks and independent penetration test.
7. Finish performance indexes/load tests against roadmap targets: p95 API reads under 500 ms, usable pages under 2 seconds on mid-range 4G, and scale design for 10,000 partners/500,000 customers/100,000 monthly orders.
8. Finish encrypted database/storage backups, retention, off-server copy and a recorded restore drill.
9. Finish metrics, uptime checks, failed-job/ledger-mismatch alerts and operator dashboards.
10. Finalize runbook, rollback/secret rotation, admin guide and partner guide.
11. Run the 20-scenario owner UAT on staging; fix or explicitly disposition every finding.
12. Seed approved production plans/services/settings, deploy the same images with production secrets, configure domain/TLS, run smoke/cutover/rollback checks and record go-live approval.

## 5. Evidence required before declaring Phase 1 complete

- `make check` passes from a clean checkout; API/web typechecks, lint, unit tests and builds pass.
- Disposable Compose Mongo/Redis tests pass with no unexplained skips for release-critical workflows.
- Playwright covers public, partner and admin happy paths, errors, permissions, mobile/tablet/desktop widths and accessibility basics.
- Every money operation has transaction, idempotency, rollback, concurrency and ledger reconciliation evidence.
- Every endpoint has permission, lower-role denial and cross-partner isolation evidence.
- Every upload/download is private, bounded, validated and served only through a short-lived permission check.
- Every admin/money mutation has append-only audit evidence; ledger and event collections reject mutation/deletion.
- Catalogue import is repeatable and no `needs_review` service is orderable.
- Reports reconcile to source collections; dashboard performance evidence uses a seeded representative dataset.
- Backup archive, storage copy and restore drill are verified on a separate disposable target.
- C1-C5 owner/external checks are explicitly marked PASS, FAIL or NOT RUN; never inferred from local tests.

## 6. Definition of delivered

Phase 1 is delivered only when the 100 roadmap tasks are either passed or have a written owner-approved deferral, Gates A-D are approved, M8-07 is reviewed, all C1-C5 evidence is complete, and the go-live checklist is signed. A screen that works only through mock data is not delivered; it must be marked `MOCK`/`MIXED` until the real API path, tests and browser flow are complete.

## 7. Working checklist for each next task

1. Read `docs/PROGRESS.md`, `docs/ROADMAP.md`, this plan and the module README.
2. Pick the first unfinished task in dependency order; do not skip a gate.
3. Write the smallest failing unit/API/isolation test.
4. Implement controller -> service -> repository only; repositories alone access MongoDB.
5. Run focused tests, then typecheck/lint/build and the relevant disposable Compose/browser test.
6. Update module README, `docs/PROGRESS.md`, `docs/STATUS.md` and `docs/MOCK_VS_REAL.md`.
7. Commit one task with its task ID; do not claim staging/production/TLS/UAT/backup/penetration evidence unless run.
