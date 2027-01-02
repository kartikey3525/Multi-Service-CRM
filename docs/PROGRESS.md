# Progress

## M8-07 TDS guard regression — 2027-01-02

- [x] Recorded owner authorization in `OWNER_AUTHORIZATION.md`; M8-07 remains unreviewed and TDS remains off.
- [x] Traced the prior failing assertion to the pre-existing `computePayoutTax` guard; commit `7f0e796` added annual-basis helpers but did not modify this function.
- [x] Added an overflow guard for basis-point multiplication without changing valid results. Focused M8 commission tests passed 39/39.

## M5 order money/document real-Mongo verification — 2027-01-02

- [x] Reused the RUNBOOK Compose replica-set setup; the first run exposed a test-service 500/404 mapping defect, not a money defect.
- [x] Corrected the disposable HTTP test setup to throw `NotFoundException` for cross-partner document reads; no product money behavior changed.
- [x] Real-Mongo order evidence passed 6/6 with 0 skipped: commission completion replay, GST split/rounding/validation, and private document isolation.

## M5 order screen API wiring — 2027-01-02

- [x] Partner order dashboard/list now call `/v1/partner/orders`; API mode can submit drafts through the real submit endpoint with loading/error feedback.
- [x] Admin order assignment, start, completion, and private document attachment now call their real `/v1/admin/orders` routes; the removed `/v1/orders/:id/status` and upload path are no longer used by these screens.
- [x] Web typecheck, lint, and web tests passed (41/41). Live browser used the real API with no stubs: admin login/2FA and `/admin/orders` loaded successfully with an empty persisted queue.
- [ ] A populated browser submission/completion flow was not claimed because the local API has no seeded orders and production submission is intentionally disabled outside isolated test databases.

## C1 API test-baseline maintenance — 2026-12-30

- [x] Corrected `health.integration.test.ts` typechecking for the Nest application and Mongo database handle without changing runtime behavior.
- [x] Root lint, typecheck, unit tests, and production build passed.
- [x] Docker-backed `make up-dev` reached healthy `db`, `redis`, `storage`, `api`, `worker`, and `web` services; the optional proxy was not started because host port 80 was already allocated.
- [x] `make api-test` passed 30/30 against the local replica-set Mongo test URI; `make mongo-probe` passed with runtime ledger privileges limited to `find+insert` and update/delete denied.
- [ ] M8-07 owner line-by-line review remains blocked; no ledger or commission behavior changed. These are local Docker checks only, not staging/production/TLS/UAT/backup/penetration-test evidence.

## B7 customer CSV HTTP verification — 2026-12-29

- [x] Rebuilt the API test image and ran the real HTTP workflow against the configured disposable Mongo URI (1/1 passed).
- [x] Verified partner isolation, duplicate reporting, formula blocking, row errors, counts, and import/export audit records.

## B2 deferred controls — 2026-12-29

- [x] Added tests for five-seat default/validated overrides and exact KYC reminder buckets (2/2 passed).
- [x] Added bounded seat, KYC reminder, and admin 2FA reset API implementations with partner scoping, idempotent outbox/notification writes, audit, session revocation, and forced re-enrollment.
- [x] Disposable real-Mongo HTTP endpoint workflow passed 1/1 for seats, KYC reminders, and admin 2FA reset.

## C2/C3 evidence follow-up — 2026-12-29

- [x] Disposable 50,000-order benchmark passed: 29.05ms, six status rows, reconciled true.
- [x] Backup wrapper tests passed 2/2.
- [ ] Live encrypted dump/restore, storage backup, and scheduling remain unrun because Mongo backup binaries are unavailable.
- [x] Full API suite passed 138/152 (14 Mongo-only skips, 0 failures); disposable B2/B7 HTTP regressions passed 2/2.

## C3 backup drill and local operations follow-up — 2026-12-29

- [x] Encrypted Mongo dump/restore passed with 50,000 source/restored orders and matching zero ledger totals in a new isolated database.
- [x] RustFS backup/restore passed for 8 objects with 0 checksum differences.
- [x] Daily/14-day schedule config and validator passed 4/4; key storage is external via `BACKUP_ENCRYPTION_KEY`.
- [x] Runbook validator passed 1/1; local health and metrics endpoints responded successfully.

## M10-01 public income calculator — 2026-12-28

- [x] Recorded bounded scope and four acceptance criteria in `docs/QUESTIONS.md`.
- [x] Extended the existing public calculator endpoint with the settings-managed disclaimer and kept published tier rates integer basis points.
- [x] Added the existing admin settings screen field and public-screen consumption; no settlement, wallet, ledger, or tax calculation behavior changed.
- [x] Mock adapter tests passed 41/41 and the A14 calculator Playwright regression passed 1/1 against `crm-gated`.

Task status and commit evidence are maintained in [ROADMAP.md](ROADMAP.md). Historical task notes and prior milestone checklists remain in [MILESTONES.md](MILESTONES.md) for reference.

## Current project checklist — 2026-12-04

### Repository and gate state

- [x] Local `main` is clean at `17543a8` (`M5-16: let assigned processors start order work`).
- [x] Local feature branches have been consolidated into `main`; remote branches were not changed.
- [x] Gate A is recorded as owner-accepted.
- [x] Gate B is recorded as accepted by agent review under owner delegation. This is not human owner review.
- [x] Gate C owner-approved on 2026-12-08. Open unrun checks remain explicitly listed in `docs/GATE_C_REVIEW.md`.
- [x] M6 start authorization recorded from the owner on 2026-12-12 for M6-01 only; no later M6 task is authorized.
- [x] MongoDB remains the primary database. Redis remains limited to sessions and queues.
- [x] Partner-owned reads and writes use repository access with `scopeToActor`; money fields use integer paise.
- [x] No secrets were read or committed, and no named application volume was deleted or recreated during the listed work.

### Phase A — frontend demo checklist

- [x] A1 dashboards: `/partner`, `/admin` implemented and unit-checked. Browser evidence remains limited as recorded in the historical A1 entry.
- [x] A2 orders: new order, order list, order detail, and admin order routes. Playwright and responsive route checks passed.
- [x] A3 wallet: partner wallet, wallet requests, and ledger screens. Playwright and responsive checks passed.
- [x] A4 applications and partner administration implemented with seeded review/manage actions and browser evidence.
- [x] A5 plans implemented with public catalogue and admin controls. Sample values still require owner confirmation before production use.
- [x] A6 services and forms implemented with versioned form-builder flows. The previously failing 375px ticket overflow was fixed and the full A6 route sweep passed.
- [x] A7 customers and leads implemented with history, reminders, consented follow-up, and conversion flows.
- [x] A8 commissions and payouts implemented with statements, rules, withdrawals, payout minimums, CSV, and settlement references.
- [x] A9 support tickets implemented for partner conversations and admin queue/reply/status actions.
- [x] A10 reports implemented with order/status and partner activity views plus permissioned CSV export.
- [x] A11 settings, audit, and users implemented with mock-backed filtering and management actions.
- [x] A12 learning and content implemented with admin-managed copy, downloads, and announcements.
- [x] A13 partner tools, network, team, and profile implemented with scoped mock flows and KYC/bank/2FA/password states.
- [x] A14 public pages and authentication implemented, including calculator, token status, separate admin/partner login, and legal draft pages.
- [ ] Production content, legal copy, calculator methodology, and live pricing remain owner/configuration follow-ups where noted in `QUESTIONS.md`.

### Phase B milestone checklist

- [x] B1 authentication, roles, sessions, permissions, audit, lockout, and isolation engineering is present. Staging identity work is deferred.
- [x] B2 partner/application engineering subset is present. Invite quotas, reminders, and 2FA reset remain deferred.
- [x] B3 plans/billing engineering evidence M3-01 through M3-13 is recorded. Quota policy and closure were decided under owner delegation. Plan-ID issuance remains default-closed until its feature flag and term configuration are enabled.
- [x] B4 wallet/ledger engineering evidence M4-01 through M4-12 is recorded. Reviews are agent reviews under delegation, not human owner reviews.
- [x] B5 services/forms acceptance M5-01 through M5-04 is recorded as closed under owner delegation. Live pricing and exact form approval remain default-closed until approved settings exist.
- [x] B6 orders Gate C approval recorded by owner on 2026-12-08. M5-05 through M5-20 evidence is documented; unrun deployed lifecycle and comprehensive accessibility checks remain open and are not marked passed.
- [ ] B7 customers/leads is not started.
- [ ] B8 commissions/payouts is not started.
- [ ] B9 support/reports/content/settings is not started as a live API milestone.
- [ ] B10 partner tools and release features is not started.

### B6 delivered slice checklist

- [x] M5-05 — approved service/form snapshots and partner draft create/list. Draft totals remain `null`; no charge, hold, invoice, payment, tax, or customer record is created.
- [x] M5-06 — partner cancellation of an unsubmitted draft with scoped compare-and-set and one immutable cancellation event.
- [x] M5-07 — partner draft/cancelled detail read with scoped event history and redacted response.
- [x] M5-08 — permissioned admin order queue/detail with bounded pagination, safe projections, and loading/empty/error states.
- [x] M5-09 — batched partner attribution in the admin queue using `PartnersRepository` and actor scope.
- [x] M5-10 — partner-issued expiring private status links with hashed tokens, rotation, redaction, and transactional issuance events.
- [x] M5-11 — fragment-based token transport and POST-body redemption to keep new bearer values out of paths and queries.
- [x] M5-12 — explicit private-link revocation with scoped audit and transactional rollback behavior.
- [x] M5-13 — partner order-book status filtering and pagination with scoped totals and empty-state handling.
- [x] M5-14 — approved GST-exclusive `basePricePaise` draft submission and atomic wallet hold in isolated tests. Owner approval and authorization are recorded in `LEDGER_REVIEW_M5-14.md`; live writes remain disabled pending a reviewed release/settlement path.
- [x] M5-15 — admin assignment of submitted orders to eligible processors, original SLA start timestamp, and immutable assignment event.
- [x] M5-16 — assigned processor starts work, preserving the assignment SLA timestamp and recording one immutable `order_started` event transactionally.
- [x] M5-17 — assigned processor moves `in_process` orders to `query` with a due date, paused SLA timestamp, trimmed reason, and one immutable `order_query` event transactionally. Permission, ownership, invalid-input, rollback, and concurrent-retry criteria are recorded in `QUESTIONS.md` item 59.

### B6 remaining work checklist

- [x] M5-18 — authorized partner resumes a queried order to `in_process`, preserving SLA fields and appending one immutable `order_resumed` event transactionally; criteria are recorded in `QUESTIONS.md` item 60.
- [x] M5-19 — commission completion provider and rule matcher implemented under the delegated contract. Focused real-Mongo HTTP completion covers authorization/isolation, private output documents, persisted hold settlement with no active hold after success, invoice/commission exactly-once retries, immutable event/audit, and rollback. Focused real-Mongo reconciliation covers synthetic balance, active-hold, duplicate-reference, and missing-business-record mismatches, repeat-run deduplication, and no automatic wallet/hold/ledger repair. See QUESTIONS items 61–62. Gate C remains open.
- [x] M5-20 — owner-authorized order rejection with exactly-once persisted-hold release, conditional wallet matching, immutable release ledger/event, rollback, replay, and reconciliation flagging. Gate C remains open.
- M5-20 follow-up evidence: Docker health checks passed and Mongo `hello` confirmed writable `rs0` primary. The focused real-Mongo workflow remains unverified because `MONGODB_TEST_URI` was not set; no application data or volumes were changed.
- The isolated-Mongo retry remains unverified: the API image has no test sources, and host access to the disposable replica-set address is denied by `EPERM`. No credentials, application data, or named volumes were read or changed.
- A read-only source mount into the disposable image also failed before tests because the image lacks `pnpm` and the mounted macOS dependencies cannot run Linux esbuild. M5-19/M5-20 real-Mongo acceptance remains pending a supported Linux-native test runner.
- A disposable Linux runner with temporary `tsx` reached the test files, but `@node-rs/argon2` failed to load its Linux/WASI native binding from the read-only macOS workspace. Acceptance remains pending a Linux-native dependency installation inside the runner.
- A Linux-native dependency installation in a disposable workspace copy stalled before tests could start and was stopped. Acceptance remains unverified pending a runner with reliable package-registry access.
- The image-only dependency rerun reached the test files but failed before Mongo setup because `reflect-metadata` is absent from the production image; a complete workspace dependency install is still unavailable. Acceptance remains unverified.
- Supplying temporary `tsx` and `reflect-metadata` still left `@nestjs/common` and other workspace dependencies unavailable in the production image. The real-Mongo acceptance remains unverified pending a complete Linux-native workspace environment.
- The local pnpm cache was tried offline in a disposable Linux workspace; it lacks `@angular-devkit/core@19.2.27`, so installation stopped before tests. Acceptance remains unverified.
- A disposable no-volume replica set and Linux-native API/shared install were then used successfully. Wallet reconciliation passed 1/1; catalogue failed without a surfaced assertion, and no dedicated M5-20 rejection integration exists. Full M5-19/M5-20 acceptance remains partial.
- Focused M5-20 rejection assertions now cover authorization, reason normalization, concurrent replay, conditional hold release, release ledger, and immutable event. API typecheck/lint pass; wallet reconciliation passes 1/1, while the catalogue workflow still fails without a surfaced assertion. Full acceptance remains partial.
- Direct Linux-runner execution with uncaught tracing produced the same file-level catalogue failure without diagnostic detail; the exact underlying assertion remains unresolved.
- The next disposable diagnosis found the runner's first concrete failure: copying `.turbo` filled the temporary filesystem (`no space left on device`). A cache-excluded copy then exposed a second startup gap, missing `@franchise-crm/shared/dist/index.js`; building the shared package inside the disposable Linux workspace fixed those setup errors. The catalogue file still emitted only Node's file-level `test failed`, so its first application assertion remains unisolated.
- The corrected runner executed `wallet-reconciliation.integration.test.ts` 1/1 against the isolated no-volume replica-set Mongo. The disposable Mongo container was removed after the run; project containers and named volumes were untouched. Mongo remained a writable `rs0` primary. M5-19/M5-20 full acceptance remains partial pending catalogue workflow decomposition.
- The catalogue failure was isolated to the test module: Nest reported `UnknownDependenciesException` because `OrdersService` requires `WalletReconciliationRepository` and the integration harness omitted that provider. Adding the provider was a harness-only fix. In the corrected disposable run, `catalogue.integration.test.ts` passed 16/16 and `wallet-reconciliation.integration.test.ts` passed 1/1 against the isolated no-volume replica set. API typecheck and `git diff --check` passed; no production database or named volume was used.
- **B6 evidence reconciliation (2026-12-08):** M5-14–M5-20 are implemented in roadmap order. The latest isolated Linux-native run is the authoritative acceptance evidence for the focused Mongo workflows; earlier unverified/failure bullets are historical attempts. The owner approved Gate C on 2026-12-08. Open items remain the full deployed HTTP lifecycle, complete deployed browser/Playwright sweep, and comprehensive accessibility audit; none is represented as passed. No M6 work started.
- Detailed review packet: `docs/GATE_C_REVIEW.md` records the lifecycle matrix, legacy-link disposition, observed checks, evidence gaps, and the owner Gate C approval. It does not mark open checks as passed.
- **Gate C legacy-link retirement (2026-12-08):** The owner authorized retirement of `/status/[token]` with a generic not-found response, retained stored data, and no application/proxy token logging; the owner later approved Gate C while leaving documented open checks unchanged. Added a test-first browser regression and changed the dynamic route to call `notFound()` before token resolution. The supported fragment/POST status flow remains intact. Repository inspection found no evidence of legacy links issued to real users. The API logger records only `request.path`; `ops/Caddyfile` has no access-log directive. Web typecheck, lint, and tests passed (41/41); focused status-link Playwright passed 2/2 and route/responsive smoke passed 4/4 at 375/768/1280/1728 px. Full deployed lifecycle, complete deployed browser sweep, and comprehensive accessibility audit remain open and are not marked passed. M6 remains unstarted.
- [ ] Complete the remaining order transitions and their permission, isolation, transaction, retry, and immutable-event tests.
- [ ] Implement and verify hold release and exactly-once settlement without reopening reviewed ledger boundaries.
- [ ] Complete remaining lifecycle SLA behavior and verify the full B6 acceptance set.
- [ ] Implement completion/refund and customer linkage or conversion.
- [ ] Complete private document workflows and published-form stability checks across the lifecycle.
- [x] Legacy status-link privacy disposition recorded and route retired; deployed request/logging verification remains an open evidence item.
- [ ] Run the complete B6 acceptance suite against the supported Compose/Mongo setup; Gate C is owner-approved, but this check remains open and must not be represented as passed.

### M6-01 authorization and catalogue import — 2026-12-12

- [x] Owner authorization to begin M6-01 recorded; it applies only to M6-01 and does not authorize later tasks, production changes, or Git history/remote operations.
- [x] Preflight verified `main` at `00510e2`, clean worktree, owner-approved Gate C, healthy Compose containers, and writable Mongo `rs0` primary.
- [x] Owner-defined catalogue import scope and five acceptance criteria recorded and closed in `QUESTIONS.md` item 64; the stale B5 roadmap label is reconciled to M6.
- [x] Test-first importer unit coverage passed 3/3: all fields/inactive state, invalid-file no-write behavior, and unchanged/change-form idempotency with preserved order snapshots.
- [x] Shared build, API typecheck, API lint, API build, shared tests 37/37, and API unit tests 83 passed with 11 Mongo-only tests skipped in the host run.
- [x] `make catalogue` ran against the local Compose Mongo primary and completed the marked fixture import; repeated imports reported `files:1, changed:0` and created no duplicate revisions. The checked-in input is a clearly marked fixture; no production prices or GST rates were approved.
- [x] Compose health and Mongo `hello` were rechecked: eight health-checked services healthy (Mongo Express has no healthcheck) and `rs0` reported `isWritablePrimary: true`.
- [ ] A dedicated disposable real-Mongo importer integration suite and browser/responsive/accessibility checks were not run for M6-01; no UI was changed and M6-02 has not started.

### M6-02 synthetic GST registration — 2026-12-14

- [x] Owner authorization and five bounded acceptance criteria recorded in `QUESTIONS.md` item 65; only this synthetic slice is authorized.
- [x] M6-02 completed its authorized synthetic GST slice; M6-03 is now the active task under standing authorization.

### M6-03 synthetic salaried ITR — 2026-12-15

- [x] Standing owner authorization and five bounded acceptance criteria recorded in `QUESTIONS.md` item 66.
- [ ] Tests and implementation pending; M6-04 remains unstarted.
- [x] Focused M6-03 suite passed 11/11; the synthetic salaried-ITR fixture remains outside `ops/catalogue/`, inactive, needs review, unpublished, idempotent, and OA-03-gated.
- [ ] No real ITR computation, filing integration, or browser/UI evidence is in scope; M6-04 remains unstarted.

### M6-04 synthetic Udyam registration — 2026-12-15

- [x] Standing owner authorization and five bounded acceptance criteria recorded in `QUESTIONS.md` item 67.
- [ ] Tests and implementation pending; M6-05 remains unstarted.
- [x] Focused M6-04 suite passed 12/12 for the synthetic Udyam fixture and fail-closed catalogue behavior.
- [ ] No government filing or browser/UI evidence is in scope; M6-05 remains unstarted.

### M6-05 synthetic monthly accounting — 2026-12-15

- [x] Standing owner authorization and five bounded acceptance criteria recorded in `QUESTIONS.md` item 68.
- [ ] Tests and implementation pending; M6-06 remains unstarted.
- [x] Focused M6-05 suite passed 13/13 for the synthetic monthly-accounting fixture and fail-closed catalogue behavior.
- [ ] No bookkeeping or browser/UI evidence is in scope; M6-06 remains unstarted.

### M6-06 synthetic one-page website — 2026-12-15

- [x] Standing owner authorization and five bounded acceptance criteria recorded in `QUESTIONS.md` item 69.
- [ ] Tests and implementation pending; M6-07 remains unstarted.
- [x] Focused M6-06 suite passed 14/14 for the synthetic one-page-website fixture and fail-closed catalogue behavior.
- [x] Implementation recorded locally; the follow-up evidence commit carries the required `M6-06:` task prefix.
- [ ] No design or browser/UI evidence is in scope; M6-07 remains unstarted.

### M6-07 synthetic needs-review report — 2026-12-15

- [x] Standing owner authorization and five bounded acceptance criteria recorded in `QUESTIONS.md` item 70.
- [x] Tests-first report coverage passed for admin permission, bounded pagination, safe metadata, and fail-closed `needsReview` semantics.
- [x] `GET /v1/admin/services/review` uses the existing `services.manage` permission; public, partner, and orderable repository paths exclude `needsReview` services.
- [x] No production catalogue data, prices, tax/legal behavior, payment, or external integration was added; M6-08 remains unstarted.
- [ ] Real-Mongo report workflow and browser/Playwright/responsive/accessibility checks were not run for this API-only slice.

### M6-08 isolated category lifecycle — 2026-12-15

- [x] Owner-authorized bounded scope and five acceptance criteria recorded in `QUESTIONS.md` item 71.
- [x] Tests-first isolated workflow added for one synthetic order per category, covering draft creation, approved-form submission/hold, assignment, processing, completion, private output, invoice, settled hold, immutable event, and idempotent replay.
- [x] The documented `make api-test` workflow subsequently passed 27/27 against the isolated `crm_test` replica set, including the M6-08 category lifecycle workflow.
- [ ] Browser, Playwright, responsive, accessibility, and M7 checks were not run; M7 remains unstarted.
- [x] Tests-first coverage passed 6/6 for the synthetic fixture, fail-closed metadata, OA-03 activation refusal, no-write validation, and idempotent form/category/service behavior.
- [x] Migration `202612140034-synthetic-gst-review.js` passed syntax validation and applied with `make migrate-dev`.
- [x] API unhealthy state was fixed by renewing only its anonymous dependency volume; Compose API health recovered. Named volumes were preserved.
- [ ] Separate-database Mongo import was attempted but denied by the local application identity; no real-Mongo M6-02 import pass is claimed. Browser, Playwright, responsive, and accessibility checks were not run.
- [x] API typecheck, lint, build, and unit tests passed (86 passed, 11 Mongo-only skipped).

### Verification checklist from the latest completed task

- [x] Root lint and typecheck passed for M5-16.
- [x] Focused real-Mongo catalogue integration passed 16/16 on a disposable replica set, including permission, ownership, rollback, and concurrent retry cases.
- [x] Compose inspection found eight health-checked services healthy; Mongo Express was running without a health check.
- [x] Mongo reported a writable `rs0` primary.
- [ ] Browser, Playwright, responsive, and accessibility checks were not run for M5-16.
- [ ] Full `make check`, migration against the application database, and host server smoke checks were not run for M5-16.

### Phase C release checklist

- [ ] Gate C approval and B6 acceptance.
- [ ] Security hardening and dependency review.
- [ ] Production configuration, deployment, backups, monitoring, and rollback evidence.
- [ ] Staging identity, Atlas authorization, IP allow-list, and release checklist from `AGENTS.md`.

## Verification status

| Item                               | Last verified (date, who, how)                                                                                                                            | Status                                |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Lint, typecheck, unit tests, build | 2026-12-01, Codex, `pnpm lint`, `pnpm typecheck`, `pnpm exec turbo run test --force`, `pnpm build`; API 76 pass/10 Mongo skipped, shared 32/32, web 41/41 | Verified locally; Mongo cases skipped |
| Mongo integration                  | 2026-12-01, Codex, focused `catalogue.integration.test.ts` in local API container; 1/1 passed against test-only DB                                        | Verified for M5-01                    |
| Authorization probe                | 2026-12-01, Codex, not run for M5-01; it does not exercise the catalogue migration or routes                                                              | Not run for this task                 |
| Migration application              | 2026-12-01, Codex, `make up-dev` applied migration; `make migrate-dev` exited 0 with no pending migration                                                 | Verified locally                      |
| Playwright/browser                 | 2026-12-01, Codex, focused one-worker order flows; 2/2 with configured standalone webServer and Chromium                                                  | Verified for focused M5-01 flows      |
| Responsive 375/768/1280            | 2026-12-01, Codex, no responsive route sweep in M5-01                                                                                                     | Unverified for M5-01                  |
| Accessibility                      | 2026-12-01, Codex, no comprehensive audit; focused flow assertions only                                                                                   | Unverified beyond focused flow        |
| Local server/site reachability     | 2026-12-01, Codex, host curl to site and `/api/health` failed to connect; Playwright server was a separate ephemeral process                              | Host routes unverified                |
| Web container health/shared import | 2026-12-01, Codex, `make up-dev`; Compose reported web healthy                                                                                            | Verified in Compose                   |
| M5-02 categories/Mongo integration | 2026-12-01, Codex, `make api-test`; 16/16 real-Mongo integration tests passed, including six category subtests                                            | Verified locally                      |
| M5-03 unpriced service/Mongo guard | 2026-12-01, Codex, `make api-test`; 17/17 real-Mongo integration tests including category and unpriced guard cases                                        | Verified locally                      |
| M5-04 public catalogue/Mongo       | 2026-12-01, Codex, focused `catalogue.integration.test.ts`; 11/11 passed, including the public read acceptance from base `4ae7e6c`                        | Reverified in M5-05                   |
| M5-05 full checks and Mongo        | 2026-12-01, Codex, `make check`; API unit 76 pass/10 Mongo-only skipped, shared 33/33, web 41/41, real-Mongo integration 20/20, `mongo-probe` passed      | Verified locally                      |
| M5-05 migrations and Compose       | 2026-12-01, Codex, `make up-dev`; pricing/order migrations applied; nine services running, eight with health checks healthy                               | Verified locally                      |
| M5-05 server reachability          | 2026-12-01, Codex, elevated host `curl` to `/` and `/api/health`; both HTTP 200                                                                           | Verified locally                      |
| M5-05 Playwright/browser           | 2026-12-01, Codex, one-worker M5 pricing/order flows + `ui-route-audit.spec.ts`; 6/6 passed in Chromium with standalone webServer                         | Verified for listed routes/flows      |
| M5-05 responsive 375/768/1280/1728 | 2026-12-01, Codex, route audit exercised each implemented route at all four widths; no route overflow reported                                            | Verified route-level layout           |
| M5-05 accessibility                | 2026-12-01, Codex, Playwright semantic landmarks and accessible control-name smoke checks; no full manual or assistive-technology audit                   | Limited smoke only                    |

Docker was denied in the sandbox but was available for this task through elevated local execution.

## 2026-12-01 — M5-01 services/forms API and dynamic order form

- Added shared service/category/form contracts and validation; NestJS catalogue routes; global Mongo catalogue models and migration; permission-gated admin service/form operations with audit records; and partner-only published-form reads. Repository code documents why global catalogue configuration is not actor-scoped. The partner demo order form loads and validates the current immutable form version and sends its answers/version with the order request.
- `pnpm lint`, `pnpm typecheck`, `pnpm build`, and `pnpm exec turbo run test --force` passed. Totals: API 76 passed, 10 Mongo-only skipped; shared 32/32; web 41/41. `node --check apps/api/migrations/202612010023-service-catalogue.js` and `git diff --check` passed.
- Focused Playwright command `pnpm exec playwright test e2e/frontend-demo-public-auth.spec.ts --workers=1 --grep 'partner can create an order from the dedicated route|partner places an order'` passed 2/2. The first focused attempt was 1/2: an ambiguous locator filled a different service card than the one submitted. Scoping the flow to the named Utility bill payments card fixed the test, and the rerun passed. The standalone production web server and Chromium ran under Playwright and shut down afterward.
- **M5-01 local Mongo acceptance follow-up (2026-12-01):** `make up-dev` passed and applied `202612010023-service-catalogue.js`; `make migrate-dev` exited 0; focused real-Mongo `catalogue.integration.test.ts` passed 1/1 against a separate test-only database. Eight health-checked services were healthy and Mongo Express ran without a healthcheck. Host curls to `http://127.0.0.1/` and `/api/health` could not connect. No responsive sweep or comprehensive accessibility audit ran. Docker required elevated local access; no volume-deleting command ran and `.env` was not read. Approved live service/pricing values remain owner follow-up.
- Release follow-ups: owner-approved live service names/prices are still required before production catalogue rollout; current demo amounts are illustrative. Confirm whether production requires a separate form approval/publish stage. M6 order persistence must validate and retain the selected form version and submitted answers.

## 2026-12-01 — M5-02 service category catalogue acceptance

- Chose the documented B5 category gap because roadmap acceptance explicitly requires six category tests and the existing category endpoint/idempotent upsert had no API-level category suite. `QUESTIONS.md` item 44 records the testable scope and assumptions.
- Added six real-Mongo subtests for public response/access, inactive filtering, sort order, bounded pagination including empty pages, normalized category reuse through service creation, and role denial without writes. The schema-contract test exposed that Mongoose rejected allowed empty descriptions and null turnaround times; fixed the model defaults/validator.
- API lint, typecheck, build, and `git diff --check` passed. API unit tests passed 76 with 10 Mongo-only skipped. The full `make api-test` passed 16/16 against local test-only Mongo databases; focused catalogue integration passed 7/7 including the six subtests.
- No server smoke test, browser, Playwright, responsive sweep, or comprehensive accessibility check was run; no web files changed. The existing Compose stack was inspected and already healthy; this task did not rebuild/restart it, apply migrations, or alter named volumes. `.env` was not read.

## 2026-12-01 — M5-03 owner-dependent price gate

- B5 still awaits owner-approved live service/pricing configuration. To keep that business input from being replaced by invented demo values, M5-03 proves the documented behavior when price remains unset: admin visibility, public catalogue exclusion, and 404 for a partner form read even when the service has a published form. Scope and assumptions are recorded in `QUESTIONS.md` item 45.
- Added one real-Mongo unpriced-service regression subtest. Existing repository filters already enforced the required behavior, so no runtime code or migration changed. Focused `catalogue.integration.test.ts` passed 8/8 (parent test plus six category cases and the price-gate case); API typecheck passed. Final lint, build, unit, and full API integration checks are recorded after completion.
- API lint, typecheck, build, and `git diff --check` passed; API unit tests passed 76 with 10 Mongo-only skipped. The full `make api-test` passed 17/17 against test-only Mongo databases; focused catalogue integration passed 8/8 including seven catalogue subtests. No web files changed; no server smoke, browser, Playwright, responsive, or accessibility checks ran. Compose/Mongo were inspected and already running; no volume was deleted, renewed, or recreated, and `.env` was not read.

2026-11-26 A1 dashboard changes: `make check` passed lint, typecheck, unit tests (web 16/16, shared 17/17, API 17 passed/2 Mongo-only skipped), and builds; Docker denied access at API integration. Browser and responsive checks were not run.

2026-11-26 A0c: owner reports `make api-test` passed repository scoping and gapless parallel invoice numbering, `make mongo-probe` passed, and billing migration applied. These owner-run checks were not repeated here. Web container is unhealthy and Playwright is not yet green. The web build/dev/start and Playwright self-hosting changes are described in A0c; validation below must reflect actual execution.

**A0c checks by Codex, 2026-11-26:** `pnpm --filter @franchise-crm/web build` passed and visibly ran the shared package build before Next.js. `pnpm lint`, `pnpm typecheck`, and web tests passed (17/17). `make up-dev` could not start because Docker access was denied at `/Users/admin/.docker/run/docker.sock`. The Playwright command's configured `webServer` ran shared and web builds successfully, then production server startup failed to bind port 3100 (`EPERM`); no browser test ran. GET `/` health response remains unverified here. Exact owner commands: `make up-dev`; then `BASE_URL=http://127.0.0.1:3100 pnpm exec playwright test e2e/frontend-demo-public-auth.spec.ts --workers=1`.

**A0d, 2026-11-26:** Owner reports `make api-test` and `make mongo-probe` passed and the billing migration was applied. Before this task owner reported web unhealthy because the dev Compose service ran the shared `predev` build without the shared source volume; owner Playwright was 5/7. Both lead error contexts show the success status and created lead, plus one empty `role=alert` outside `<main>` (Next's route announcer), not an app error. The assertion now checks `main [role="alert"]`. Docker dev builds shared in the Dockerfile `shared-builder` stage and starts Next directly; Playwright now starts the same standalone server output as production.

**A0d checks by Codex, 2026-11-26:** `pnpm lint`, `pnpm typecheck`, web tests (17/17), and web production build passed. `make up-dev` could not run because Docker socket access was denied. Playwright's shared/web builds and standalone asset staging ran, but server bind failed with `listen EPERM` on port 3100; no browser tests ran. Container health and GET `/` remain unverified.

**A3 — Wallet, 2026-11-26:** Added partner wallet top-up proof/date submission and request history, the `/admin/wallet-requests` finance review route (retaining `/admin/wallet/topups` as an alias), rejection reasons, and admin ledger search/type filtering/CSV export/audited integer-paise adjustments. Mock proof records contain private object-key metadata only; they expose no public URL and do not represent real object storage. Tests cover required proof, file type/size checks, rejection reason, one-time approval/credit, duplicate reference protection, permission denial, and adjustment ledger search. The browser flow covers submission, private marker, rejection, and adjustment.

**A3 checks by Codex, 2026-11-26:** `pnpm lint`, `pnpm typecheck`, web tests (22/22), and web build passed. `BASE_URL=http://127.0.0.1:3100 pnpm exec playwright test e2e/frontend-demo-public-auth.spec.ts --workers=1` passed 12/12; the route sweep checked 375/768/1280 px and found no horizontal overflow, unlabeled buttons, console errors, or page errors on scanned routes. A browser-only button-name check ran; no comprehensive accessibility audit was performed. `make check` passed lint, typecheck, all unit tests (shared 17/17, API 17 passed and 2 Mongo-only skipped, web 22/22), and builds, then stopped at `make api-test` because Docker access was denied at `/Users/admin/.docker/run/docker.sock`; `mongo-probe` did not run. Mongo integration, authorization probe, Compose health, and a separate persistent dev server were not verified in this task. Standalone Playwright server and browser did run successfully.

## A6 services and form builder — 2026-11-27

- Implemented public service catalogue, admin service create/edit/activation, and permission-gated versioned service forms on the local mock adapter.
- Verification: web lint and typecheck passed; web unit tests passed 27/27; production web build completed in the Playwright server setup; the A6 flow and responsive route sweep passed at 375/768/1280. The complete one-worker Playwright suite was 17/18: A6 tests passed; an existing `/admin/tickets` route overflowed at 375px. Docker/Compose, `make check`, API integration and Mongo checks were not run. No comprehensive accessibility audit was run.
- Final A6 rerun: after scoping A6 table styles to the service table, `pnpm exec playwright test e2e/frontend-demo-public-auth.spec.ts --workers=1` passed 18/18, including the all-route 375/768/1280 sweep. This supersedes the prior run's `/admin/tickets` 375px overflow result.

## A13 — Partner tools, team, and profile (2026-11-27)

- Existing invoice and lead-page flows remain mock-backed and were exercised by the Playwright partner-growth flow.
- Added scoped downline network order count, completed count, and gross recorded-value summary; made loading, retry/error, and empty states visible.
- Added partner-owned staff permission editing with permission-subset and role enforcement; status toggles remain available.
- Added editable partner business/contact/GST profile, last-four-only bank data, simulated 2FA preference, mock password-change form, and preserved private KYC upload/audited retrieval.
- Checks: `pnpm --filter @franchise-crm/web test` 39/39; lint passed; typecheck passed; `git diff --check` passed; focused A13 Playwright 1/1 passed. Full Playwright 25/26: route sweeps at 375/768/1280 and A13 passed; unrelated A6 form-builder test failed because expected `version 2` success message was absent. Docker, `make check`, API integration, Mongo, and comprehensive accessibility checks were not run. Route-sweep button-name checks passed.
- Mock bank/profile preference behavior is not production banking or TOTP enrollment. Network gross is all-time fixture-derived recorded order value, not accounting revenue; see `docs/QUESTIONS.md`.

## A14 — Public pages and authentication (2026-11-27)

- Added a public income calculator backed by seeded tier-default rates, integer-paise estimates, and a clear non-guarantee disclaimer; added secure-token order status at `/status/[token]` and switched generated tracking links to it while retaining manual `/order-status` lookup.
- Added `/terms`, `/privacy`, and `/refunds` routes with explicit draft placeholders because approved owner text is not present. Added calculator and legal-page navigation links; kept partner and admin login entry points separate.
- Tests: `pnpm --filter @franchise-crm/web test` passed 40/40; lint, typecheck, message JSON parse, and `git diff --check` passed. The A14 Playwright flow passed 1/1, including valid/invalid tokens and separate login error states. Full one-worker Playwright was 26/27; the 375/768/1280 route sweep and A14 flow passed, while the existing A6 form-builder test failed to find its `version 2` message in the full-suite context. The exact A6 test passed in isolation before A14 and after the full run.
- Docker/Compose, `make check`, API integration, and Mongo checks were not run. Accessibility evidence is limited to route-sweep named-button checks; no comprehensive audit was run. Legal wording and calculator method need owner confirmation; see `docs/QUESTIONS.md`.

## M3-13 — Plan-ID entitlement status (2026-11-30)

- Added transactional entitlement snapshots on application approval, a default-closed `policy_required` transition after successful invoice payment, a partner-scoped status endpoint, and partner profile status/error/empty states. No IDs are issued until the owner defines the meaning and cadence of `idQuota` (QUESTIONS item 11); no ledger or money behavior changed.
- `make check` passed: API unit 70/70 (9 Mongo-only cases skipped in host phase), shared 27/27, web 41/41, build 59 routes, Mongo integration 9/9, and `make mongo-probe`. `make migrate-dev` and read-only migration/index/validator inspection passed.
- Focused Playwright passed 15/15 with status/error/empty flows, ledger filters/pagination/CSV/401/403/stale-response checks, finance queue states, and route sweep at 375/768/1280/1728 px. `make up-dev` passed; eight health-checked Compose services were healthy and Mongo Express was running without a Compose healthcheck. Host HTTP checks returned 200 for site, API health, Mailpit, and Mongo Express. No volumes were deleted, renewed, or recreated; `.env` was not read.
- Independent review under owner delegation found and fixed profile loading, internal-ID response exposure, and incorrect payment-audit prior state; final re-review found no further actionable issue. Review is agent-authored, not a human review. B3 remains complete-but-gated on the unresolved owner quota policy; B5 has not started.

## M5-04 — public service catalogue read acceptance (2026-12-01)

- Added a focused real-Mongo regression subtest for public service visibility, ordering, pagination, totals, empty pages, and public cost redaction. Existing repository behavior already implements the tested contract; no price or form-approval policy was inferred.
- API lint, typecheck, build passed; API unit tests passed 76/76 with 10 Mongo-only cases skipped. `pnpm --filter @franchise-crm/api test:integration` ran 10 integration parents, all skipped because `MONGODB_TEST_URI` was unavailable; `git diff --check` passed. Docker/Compose state could not be inspected: Compose required Mongo URI variables absent from the environment and direct Docker socket access was denied. No browser, Playwright, responsive, accessibility, or Mongo acceptance check ran. No `.env` read and no containers or volumes changed.

## M5-05 — default-closed pricing and partner draft orders (2026-12-01)

- Closed B5 under owner delegation as complete-but-gated: new per-service integer-paise pricing revisions remain unapproved until an admin with `settings.manage` approves effective values; exact immutable form versions require separate approval. No production prices/tax rules were entered. Scope/criteria are in `QUESTIONS.md` item 47 and assumptions in `DECISIONS.md`.
- Added partner draft-order create/list APIs with actor-derived ownership, `scopeToActor` reads/idempotency, approved service/form snapshots, append-only immutable events, and a single Mongo transaction. Draft `totalPaise` is null and no charge, hold, invoice, payment, tax calculation, or customer record is created. Remaining B6 lifecycle/settlement work is still unchecked.
- `make check` passed: lint, typecheck, build, shared 33/33, API unit 76 passed/10 Mongo-only skipped, web 41/41, real-Mongo integration 20/20, and `make mongo-probe`. Focused catalogue integration passed 11/11, including the new order/event rollback and concurrent same-key idempotency cases. Both new migration files passed `node --check`.
- `make up-dev` applied `202612010024-service-pricing-approval.js` and `202612010025-order-drafts.js`; all nine Compose services ran and all health-checked services were healthy. Host curl returned HTTP 200 for `/` and `/api/health`. No volumes were deleted and `.env` or secrets were not read or printed.
- Playwright passed 6/6 for the M5-05 pricing and draft-order flows plus the route audit at 375/768/1280/1728px. It started the standalone Next server and Chromium. Route semantic/name and overflow checks passed; no manual browser review or comprehensive accessibility audit was done. The initial browser attempt was 5/6 because the test expected shortened approval copy; the assertion was corrected to the exact app message.
- An independent agent reviewer completed a fresh review under the standing delegation. Review findings—unknown form answer rejection, session propagation, forced rollback coverage, immutable `order_events` placement, concurrent idempotency coverage, and `OrderModel` scope-guard registration—were fixed and rechecked. The final disposition is an agent review, not human approval. No later B6 task was started.

## M5-06 — scoped partner cancellation of unsubmitted drafts (2026-12-01)

- Chose the smallest documented B6 lifecycle transition that does not require wallet/ledger work: a partner cancels a still-unsubmitted persisted draft. `QUESTIONS.md` item 48 records six testable criteria and assumptions under the standing owner delegation. B6 and Gate C remain open.
- Added `POST /v1/partner/orders/drafts/:orderId/cancel`, bounded reason validation, actor-scoped order lookup/compare-and-set, and a transactional append-only cancellation event. Only a draft can transition; repeat and concurrent retries return the cancelled state without duplicate events. Migration `202612010026-order-draft-cancellation.js` widens validators without editing applied migrations and refuses a downgrade that would invalidate stored cancellations.
- API-mode `/partner/orders` now loads the persisted scoped order list and offers cancellation only on drafts, with loading, empty, error/retry, and success feedback. No wallet/ledger/payment/invoice/customer/tax record is changed; draft `totalPaise` remains null.
- Test-first result: the new Mongo integration initially reproduced the missing endpoint as 404. After implementation, the focused test passed 12/12 against a throwaway Mongo replica set. `pnpm lint`, `pnpm typecheck`, `pnpm test` passed (shared 34/34, API 76 passed/10 Mongo-only skipped, web 41/41); `make check` passed all checks and 21/21 real-Mongo integration tests plus the Mongo authorization probe. `make migrate-dev` applied migration 026; `make up-dev` completed with Compose health checks passing. Internal web and API health requests returned 200.
- Playwright passed 7/7 for M5-05/M5-06 flows and route checks. The route sweep covered 375/768/1280/1728 px, checking landmarks, named controls, and page-level overflow. First run was 6/7 due a generic locator matching Next's empty route announcer and the app alert; the locator now targets the app's main region. No manual browser walkthrough or comprehensive accessibility audit was run. No volume-deleting command or secret access occurred.

## M5-07 — scoped partner draft order detail (2026-12-01)

- Selected the smallest read-only B6 gap: partner detail for persisted M5-05 draft/cancelled orders. `QUESTIONS.md` item 49 records five testable criteria and assumptions under the standing owner delegation.
- Added `GET /v1/partner/orders/:orderId`; order and immutable event history are repository reads scoped with `scopeToActor`. The route requires `orders.read`, hides invalid/missing/out-of-hierarchy IDs, and returns an allowlisted response without idempotency internals, actor IDs, private file keys, or payment data.
- The API-mode partner detail route now renders the saved service/customer/form snapshot and chronological events, plus retry/error/loading guidance and back navigation. Mock detail behavior remains unchanged; no ledger, wallet, money movement, pricing, or tax logic changed.
- Initial Mongo test reproduced the route gap as 404. Implementation initially returned 500 because nested Mongoose internals failed strict response validation; explicit field selection fixed it. Final `make check` passed lint, typecheck, build, shared tests 35/35, API unit tests 76 passed/10 Mongo-only skipped, web tests 41/41, all 22 real-Mongo integration tests, and `make mongo-probe`. The focused live-service/order Playwright spec passed 4/4; it checked the detail error/retry flow, snapshot, event timeline and named navigation, plus overflow at 375/768/1280/1728 px. Its first full run was 3/4 because the older cancellation test's generic status locator matched both success and list-loading messages; the success assertion is now scoped and all four pass. `git diff --check` passed.
- Compose inspection before changes showed health-checked API/Mongo/Redis/storage/web/worker/proxy/Mailpit services healthy, with Mongo Express running without a health check. The integration suite used the throwaway Mongo replica-set test database. No migration or container rebuild was needed. No local data/volumes were deleted; no `.env` or secrets were read. This implements M5-07 only; B6 and Gate C remain open.

## M5-08 — admin order queue and draft detail (2026-12-01)

- Selected the next safe B6 slice: read-only admin queue/detail for persisted draft and cancelled orders. Scope, five acceptance criteria, and assumptions are in `QUESTIONS.md` item 50. B6 and Gate C remain open.
- Added admin `orders.read`-guarded queue and detail endpoints. Repository reads use `scopeToActor`; admin's authorized view is network-wide. The queue has deterministic ordering and bounded pages; safe responses exclude request hashes, idempotency keys, actor IDs, and money/ledger fields. API-mode admin orders now uses the persisted page and safe detail component; demo behavior remains intact.
- Final `make -s api-test` passed 23/23 against the test-only Mongo replica set. Its strict shared response contract caught an omitted `serviceId` in the Mongo projection; that gap was fixed before the final pass. `pnpm lint`, `pnpm typecheck`, and `pnpm test` passed (shared 36/36, API 76 passed/10 Mongo-only skipped, web 41/41). Focused Playwright passed 2/2 with queue/detail, empty/error/retry, no-write, and 375/768/1280/1728 px overflow checks. Playwright's webServer production build and Chromium run succeeded.
- Pre-change Compose inspection showed API, Mongo, Redis, storage, web, worker, proxy, and Mailpit healthy; Mongo Express had no health check. No migration was required. No `make up-dev`, `make mongo-probe`, or manual server run was performed; no volume-deleting command or secret access occurred. Accessibility checks were automated UI semantics only, not a manual audit. No M5-09 work started.

## M5-09 — admin order queue partner attribution (2026-12-02)

- Tests first reproduced the missing partner summary in the live admin queue. A batched, permission-checked `PartnersRepository` lookup now returns only partner code/business name and uses `scopeToActor`; the API and dashboard display this summary with an ID fallback.
- Focused Mongo integration passed 14/14 against the test-only replica set; shared tests 36/36. Root lint, typecheck, and tests passed (API 76 passed/10 Mongo-only skipped, web 41/41). Focused admin-order Playwright passed 2/2, including 375/768/1280/1728 px overflow checks.
- Docker container inspection showed the `franchise-crm` Compose project healthy (Mongo Express has no health check); Mongo reported `rs0`. No migration, `make up-dev`, authorization probe, full browser suite, manual accessibility audit, or host-server check ran. Gate C was not crossed; no volume-deleting command or secret access occurred.

## M5-10 — partner-issued private order status links (2026-12-02)

- Added the M5-10 scope, six testable acceptance criteria, and explicit capability-link assumptions to `QUESTIONS.md` item 52 under owner delegation. B6 and Gate C remain open.
- Focused real-Mongo integration passed 15/15 on the throwaway replica-set database after first reproducing the missing route as 404. It verifies partner permission/isolation, hashed-only tokens, expiry, rotation/revocation, response redaction/no-store, migration/indexes, append-only issuance events, and transactional rollback when event writing fails.
- `pnpm lint`, `pnpm typecheck`, and `pnpm test` passed (shared 37/37, API 76 passed/10 Mongo-only skipped, web 41/41); final `pnpm build` passed. Focused `pnpm exec playwright test e2e/m5-order-status-link.spec.ts --workers=1` passed 1/1 and checked the failure/retry link flow and 375/768/1280/1728 px overflow. Playwright built/launched its configured production server and Chromium. Initial sandbox binding failed with `EPERM` on localhost:3100; authorized rerun passed.
- Read-only Compose check showed all health-checked services healthy and Mongo replica set `rs0` (Mongo Express has no health check). Migration was applied only by integration setup to a unique test DB; no app DB migration, `make up-dev`, mongo-probe, full Playwright suite, manual accessibility review, or standalone host server check ran. No volumes were deleted/changed and no secrets were read. M5-11 was not started.

## M5-11 — private status-link transport hardening (2026-12-02)

- Code review found the M5-10 bearer value was embedded in a path (`/status/<token>`) and then repeated in a GET query. M5-11 scope, five acceptance criteria, and legacy-link assumptions are recorded in `QUESTIONS.md` item 53. Newly issued links now put the token in a URL fragment (`/status#<token>`), which is not sent in the HTTP request. The page removes the fragment from browser history/address before lookup, clears its token field, and redeems through `POST /v1/public/orders/status` with JSON. The public controller no longer accepts GET query redemption; response redaction, `no-store`, token hashing, expiry/rotation, and partner scoping remain unchanged. Legacy `/status/[token]` links remain temporarily supported and scrub the address after loading; rotate them if the original inbound path must not expose the token.
- Test-first evidence: the Mongo integration now rejects old GET redemption and verifies POST-body lookup while retaining permission, isolation, expiry, rotation, redaction, and rollback checks. The final focused integration passed 15/15 against a temporary no-volume test Mongo replica set. The initial attempt against development Mongo failed because it requires authentication; credentials were not inspected. The temporary test replica initially advertised an unresolvable hostname; its member was set to its private test-network IP, after which the suite passed. No application database or named volume was touched.
- Root `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build` passed. API unit tests were 76 passed/10 Mongo-only skipped; web tests were 41/41; shared tests passed. Focused `pnpm exec playwright test e2e/m5-order-status-link.spec.ts --workers=1` passed 1/1 after correcting the test's accessible-name locator. Chromium and the configured production web server ran; browser assertions covered generated fragment URL, address cleanup, POST body/no-token URL, status content, `no-referrer`, and responsive overflow at 375, 768, 1280, and 1728 px.
- Read-only Docker inspection found the active `franchise-crm` health-checked containers healthy and Mongo `rs0` writable primary (Mongo Express has no health check). No app migration, `make up-dev`, `make mongo-probe`, full Playwright suite, standalone server check, manual browser run, or manual/comprehensive accessibility audit was performed. Automated semantic/control assertions only. No secrets were read, no named volume was deleted, and no later task was started. B6 and Gate C remain open; Gate C was not crossed.

## M5-12 — explicit private status-link revocation (2026-12-03)

- Added scoped revocation and a transactional audit entry for the partner order detail action. Existing links can be disabled without issuing a replacement. The audit excludes both the token and its hash. See `QUESTIONS.md` item 54.
- Focused Mongo integration passed 15/15 on a disposable replica set after the initial missing-route failure. Root lint, typecheck and tests passed, as did the API and shared builds. The focused Chromium flow passed 1/1 with stubbed API responses, accessible controls and feedback, and overflow checks at 375, 768, 1280 and 1728 px.
- Read-only Docker checks found healthy Compose services and Mongo `rs0` writable primary. Application data and named volumes were preserved. B6 and Gate C remain open.

## M5-13 — live partner order-book filters (2026-12-03)

- Added server-side status filtering and page controls for the authorized partner order list. Criteria and assumptions are in `QUESTIONS.md` item 55.
- Root lint and typecheck, shared build and API unit tests passed. Dedicated Mongo integration passed 15/15. Focused Playwright passed 2/2 in Chromium with stubbed API responses and order-book viewport checks at 375, 768, 1280 and 1728 px.
- Docker inspection found the Compose services healthy where health checks were configured, and Mongo `rs0` writable. See `STATUS.md` for the open Gate C summary and remaining owner review and approval.

## B6 follow-up — M5-14 review packet prepared (2026-12-03)

- Verified the clean worktree at `2111824` on `frontend-demo`; read-only Compose inspection found nine running services, eight health checks healthy, and Mongo Express without a health check. Mongo `hello` reported `rs0` writable primary; detailed replica status requires authentication and was not retried with credentials.
- Reconciled the first remaining lifecycle edge from SPEC §5.3 as M5-14: partner draft submission with price check and wallet hold. Because this requires a new wallet reservation and the ledger/accounting boundary is not yet reviewed for order holds, implementation is blocked pending owner line-by-line review and confirmation of the hold amount rule. The scope and acceptance criteria are in `QUESTIONS.md` item 56; the concrete review packet is `docs/LEDGER_REVIEW_M5-14.md`.
- Documentation only. No tests, migration, server, browser, Playwright, responsive, or accessibility checks were run. No application data, containers, or named volumes were changed. Gate C remains open; M6 was not started.

## M5-14 — partner draft submission and wallet hold (2026-12-04)

- Recorded the owner-approved GST-exclusive amount rule. Isolated submissions reserve wallet funds transactionally with the order and event. Finance debits protect reservations and reconciliation checks them against active holds.
- Root lint, typecheck, and tests, API build, 18 focused Mongo tests, and two focused Chromium Playwright tests passed. Compose health and Mongo primary were checked read-only. See `STATUS.md` for responsive and accessibility evidence and remaining Gate C blockers.

## M5-15 manual assignment (2026-12-04)

Added the scoped admin assignment endpoint, SLA start timestamp, and transactional immutable event. Root lint and typecheck passed, and the isolated Mongo suite passed 16/16. Gate C remains open.

## M5-16 start order work

Added the assigned-processor transition from `assigned` to `in_process` with an immutable event and the original SLA timestamp. See STATUS for verification.

## M7-02 customer detail slice — 2026-12-15

- [x] Owner standing authorization covers M7-02 through M7-08; the bounded M7-02 scope and five acceptance criteria are recorded in `QUESTIONS.md`.
- [x] Partner-scoped synthetic customer, multiple validated GSTIN businesses, append-only notes, optional order linkage, newest-first service history, and customer detail rendering implemented.
- [x] Focused model/migration tests, root lint/typecheck/tests, and local forward migration passed.
- [x] Available Playwright route/responsive audit passed 4/4 across the supported viewport checks.
- [ ] CSV import preview/export, real-Mongo customer API workflow, and comprehensive accessibility audit remain open; M7-03 was not started.

## M7-03 lead pipeline slice — 2026-12-15

- [x] Standing M7 authorization and five acceptance criteria recorded in `QUESTIONS.md`.
- [x] Partner-scoped manual lead create/list with stage/search filters, ordered stage changes, and append-only activities implemented through repository/service/controller boundaries.
- [ ] Full project checks and browser/responsive/accessibility evidence remain to be run; lead owner assignment, follow-ups, conversion, CSV, and M7-04 remain out of scope.

## M7-04 lead conversion slice — 2026-12-15

- [x] Standing M7 authorization and five acceptance criteria recorded in `QUESTIONS.md`.
- [x] Scoped `won` lead conversion creates one linked customer transactionally with unique source-lead idempotency.
- [ ] Full project checks, real-Mongo conversion workflow, and browser/accessibility evidence remain open; draft-order creation and M7-05 are not started.

## M7-06 recurring-service follow-up offers — 2026-12-16

- [x] Standing owner authorization and bounded scope/criteria recorded in `QUESTIONS.md` item 71.
- [x] Partner-scoped recurring offer model, validation rules, repository/service/controller, idempotent source-order uniqueness, and forward migration added.
- [ ] Focused tests, full lint/typecheck/build, real-Mongo workflow, and any available runtime evidence remain to be run. No UI or M7-07 work started.

## M7-07 dashboard widgets — 2026-12-16

- [x] Standing owner authorization and bounded scope/criteria recorded in `QUESTIONS.md` item 72.
- [x] Partner-scoped lead funnel and due-this-week reminder counts implemented through repository/service/controller boundaries.
- [ ] Full project checks, real-Mongo workflow, and runtime evidence remain to be run. No UI, notification, money, or M7-08 work started.

## M7-08 restricted staff permission tests — 2026-12-16

- [x] Standing owner authorization and bounded scope/criteria recorded in `QUESTIONS.md` item 73.
- [x] Restricted lead/customer reads are denied before model access; permitted staff retain `scopeToActor` hierarchy boundaries.
- [ ] Full project checks, real-Mongo workflow, and runtime evidence remain to be run. M8 remains unstarted.

## M8-01 commission/payout data foundation — 2026-12-17

- [x] Owner authorization and bounded scope/criteria recorded in `QUESTIONS.md` item 74.
- [x] Commission/payout models, idempotent migration, unique batch membership, and actor-scoped repository reads implemented.
- [ ] Owner line-by-line review, full project checks, real-Mongo migration/workflow, and runtime evidence remain open. M8-02 was not started.

## M8-02 commission rule administration and preview — 2026-12-18

- [x] Owner authorization, M8-01 delegated review, and bounded criteria recorded in `QUESTIONS.md` items 74–75 and `docs/LEDGER_REVIEW_M8-01.md`.
- [x] Permissioned admin rule CRUD/activation and read-only integer-safe preview implemented; M8-03 resolution is out of scope.
- [ ] Owner line-by-line review, full project checks, real-Mongo workflow, browser/accessibility evidence, and any UI API switch remain open. M8-03 was not started.

## M8-03 commission rule resolution — 2026-12-18

- [x] Owner authorization, bounded scope, and five acceptance criteria recorded in `QUESTIONS.md` item 76.
- [x] Pure resolver and 23 table-driven tests cover specificity, priority, validity, deterministic ties, and integer-safe calculation.
- [ ] M8-02 real-Mongo route workflow and delegated review open items remain unresolved; browser/Playwright/responsive/accessibility checks were not run. M8-04 is not authorized.

## M8-04 commission engine completion integration — 2026-12-18

- [x] Owner authorization, bounded scope, and six acceptance criteria recorded in `QUESTIONS.md` item 77.
- [x] Completion provider applies resolved partner/upline rules with integer-paise credits and per-partner idempotency; compound unique index migration added.
- [ ] Line-by-line review, dedicated upline/concurrent commission and reconciliation workflows, and browser/accessibility evidence remain open. Root lint/typecheck/unit checks passed; existing M5-19 real-Mongo workflow passed 1/1 and catalogue workflow passed 17/17. M8-05 is not authorized.

## M8-05 partner commission read pages — 2026-12-18

- [x] Owner authorization, bounded scope, and five criteria recorded in `QUESTIONS.md` item 78.
- [x] Partner own/downline read endpoints and live-mode screen wiring implemented with safe metadata, pagination, date filters, loading/error/empty states, and responsive controls.
- [x] Focused response tests 2/2, isolated Mongo workflow 1/1, root lint/typecheck/unit tests (API 119/130 with 11 skips; web 41/41), and Playwright 1/1 passed.
- [ ] M8-04 and M8-05 line-by-line reviews remain agent-review evidence; comprehensive manual accessibility audit is open. M8-06 is not authorized.

## M8-06 partner payout request — 2026-12-18

- [x] Owner authorization and bounded criteria recorded in `QUESTIONS.md` item 79; M8-07 remains unauthorized.
- [x] Added partner-scoped pending payout create/list boundaries with approved-setting fail-closed behavior, fresh 2FA, bank/PAN presence checks, integer-paise validation, idempotency index, audit and optional outbox transaction writes.
- [x] Added forward migration `202612180042-payout-request-idempotency.js` for legacy request keys, unique idempotency index, and payout settings validation.
- [x] Focused payout validation and existing foundation tests passed; API lint/typecheck passed. Real-Mongo payout concurrency/rollback, browser, Playwright, responsive, accessibility, and full-stack checks remain to run.
- [ ] M8-05/M8-06 line-by-line review evidence remains required; no ledger balance mutation or M8-07 work was started.

## M8-07 admin payout batches — 2026-12-18

- [x] Owner authorization and bounded criteria recorded in `QUESTIONS.md` item 80; M8-08 is separately authorized, while M8-07 remains awaiting owner review.
- [x] Added finance-admin-only pending-request selection, TDS calculation from approved settings, redacted CSV export, idempotent bank-reference payment, transactional wallet debit/immutable payout ledger entries, audit and outbox notification.
- [x] Added forward migration `202612180043-payout-batches.js` for batch fields, request membership, TDS metadata and payout ledger reference validation.
- [x] Root lint, typecheck, unit tests and build passed; API 119 passed with 12 Mongo-only skips, shared 37/37 and web 41/41. Focused TDS/CSV tests passed.
- [ ] Real-Mongo batch concurrency/rollback, browser, Playwright, responsive, accessibility and owner line-by-line M8-07 review remain open. No M8-08 work started.

## M8-08 payout settings — 2026-12-18

- [x] Owner authorization and bounded scope/criteria recorded in `QUESTIONS.md` item 81; M8-09 is completed under the later standing authorization and M8-07 remains awaiting owner review.
- [x] Added settings-permission payout settings API, fail-closed defaults, integer-paise/basis-point validation, transactional before/after audit, and forward validator migration.
- [x] Added the accountant note and payout minimum/TDS fields to the existing admin settings screen and mock adapter without changing wallet or ledger behavior.
- [ ] Real-Mongo migration/API workflow, browser, Playwright, responsive, accessibility and owner line-by-line M8-07 review remain open.

## M8-09 annual commission summary export — 2026-12-22

- [x] Standing owner authorization and bounded criteria recorded in `QUESTIONS.md` item 82; M8-10 and B9 remain unauthorized.
- [x] Added a partner-permissioned annual CSV summary using April–March financial years, actor-scoped repository reads, integer-paise credit/reversal/net totals, and an export audit event.
- [x] The export is read-only and excludes order-level PII and downline data; no commission, payout, wallet, or ledger records are changed.
- [ ] Real-Mongo summary/isolation workflow, browser, Playwright, responsive, accessibility, and deployed HTTP evidence remain open.

## M9-01 partner ticket intake — 2026-12-22

- [x] Standing owner authorization and bounded criteria recorded in `QUESTIONS.md` items 83–84; M9-02 remains next and B10/Phase C are unauthorized.

## M9-02 notification centre — 2026-12-22

- [x] Bounded scope and six acceptance criteria recorded in `QUESTIONS.md` item 85 under the standing owner authorization.
- [x] Mongo-backed partner notification list/unread count, idempotent mark-read, and per-type email preference API implemented with actor-scoped repositories and audit records.
- [x] No email delivery, wallet, ledger, commission, payout, or external integration behavior was added; M9-03 remains next.

## M9-03 orders-by-status report — 2026-12-22

- [x] Bounded scope and six criteria recorded in `QUESTIONS.md` item 86.
- [x] Added permissioned admin status/count report with half-open date filters and redacted CSV export; no writes or financial mutations.
- [x] M9-04 remains next; Gate D is not crossed.

## M9-05 content lesson slice — 2026-12-22

- [x] Bounded scope and six criteria recorded in `QUESTIONS.md` item 87.
- [x] Added admin text-lesson create/list and partner published-content reads with validation and audit logging.
- [x] M9-06 remains next; Gate D is not crossed.

## M9-06 company/GST settings — 2026-12-22

- [x] Bounded scope and six criteria recorded in `QUESTIONS.md` item 88.
- [x] Added permissioned global company/GST settings read/update with validation and audited changes; bank/payment settings remain out of scope.
- [x] B9 task sequence is complete. Gate D evidence summary is recorded in `docs/GATE_D_REVIEW.md`; B10 is not started.

## M9-04 real dashboard data — 2026-12-22

- [x] Added the live admin `/v1/admin/reports` payload from persisted orders and scoped partner summaries.
- [x] No financial mutations or external integrations were added; M9-05 remains next and Gate D is not crossed.
- [x] Added Mongo-backed partner ticket create/list/detail with category, bounded description, optional order link, permission checks, actor-scoped repository reads, and audited creation.
- [x] Added forward support-ticket migration and model validation; no wallet, ledger, commission or payout data changes.
- [ ] Real-Mongo ticket workflow, browser, Playwright, responsive, accessibility and deployed HTTP evidence remain open.

## M10-02 partner invoice API — 2026-12-28

- [x] Bounded scope and five acceptance criteria recorded in `QUESTIONS.md`; PDF generation remains explicitly deferred to a PDF/storage slice.
- [x] Added partner-scoped Mongo client and invoice history/create routes with integer-paise line validation, configured GST rounding, and April–March numbering.
- [x] Tests-first rule coverage passed 3/3 (API package run: 130 passed, 12 Mongo-only skips); API typecheck and lint passed. Real-Mongo and browser checks were not run in this task.
- [x] Fixed the test-config module/declaration errors without excluding tests or loosening type rules; full API typecheck now passes.
- [ ] Real-Mongo sequence/concurrency and live partner-browser evidence remain open; M10-03 is next.

## M10-03 lead pages — 2026-12-28

- [x] The existing partner lead-page workflow already validates consent, rate-limits by IP/page, and silently discards non-empty honeypots; the public preview now includes an unfocusable `website` honeypot field.
- [x] Existing mock regression coverage passed for public capture, honeypot handling, consent, rate limits, ownership and staff permissions. Live API/browser checks were not run because Docker is unavailable.
- [ ] Real-Mongo lead-page workflow and responsive/accessibility evidence remain open; M10-04 is next.

## M10-04 team management — 2026-12-28

- [x] Existing partner team management meets the bounded criteria: partner-scoped list, duplicate-safe invite, active/disabled staff state, owner protection, and permission-subset validation.
- [x] Mock regression coverage for invitation, hierarchy isolation, owner protection and permission editing passed as part of the 41/41 web test run. Real-Mongo and browser checks were not run because Docker is unavailable.
- [ ] Live API, responsive/accessibility and end-to-end team evidence remain open; M10-05 is next.

## M10-05 public settings/content pages — 2026-12-28

- [x] Added a public settings payload for terms/privacy/refunds and admin-managed text fields; blank values retain the owner-approved-wording placeholder.
- [x] Tests-first mock settings regression passed; web tests passed 41/41, web typecheck and lint passed. Docker/Mongo and live browser checks were not run because the Docker socket is unavailable.
- [ ] Real-Mongo/public HTTP, Playwright, responsive/accessibility and owner-approved legal wording remain open. M10 is complete through M10-05; Phase C requires new authorization.

## M10-06 security headers — 2026-12-28

- [x] Added tested API response headers for MIME sniffing, framing, referrer and browser permissions at bootstrap; no dependency or secret was added.
- [x] API test run passed 131 with 12 Mongo-only skips; API typecheck and lint passed.
- [ ] Docker/Mongo, live HTTP, dependency audit, upload scanning, CSP/HSTS policy and independent penetration testing remain open.

## M10-07 dashboard performance — 2026-12-28

- [x] Added a named compound order index for partner/status/total dashboard aggregation and a reversible migration test.
- [x] API tests passed 132 with 12 Mongo-only skips; typecheck and lint passed. The existing 50,000-order benchmark harness remains fixture-scoped and was not run because Docker/Mongo is unavailable.
- [ ] Real-Mongo explain/timing, load testing and full performance target evidence remain open.

## M10-08 encrypted backup tooling — 2026-12-28

- [x] Added a local-only `scripts/backup-local.cjs` wrapper for encrypted `mongodump` archives and non-destructive `mongorestore`, with required inputs, no secret logging and no-overwrite protection.
- [x] Backup configuration/command tests passed 2/2. Real backup, storage archive, and restore drill were not run because Docker/Mongo is unavailable.
- [ ] Nightly scheduling, storage backup and recorded restore drill remain open.

## M10-09 observability baseline — 2026-12-28

- [x] Added in-process request counters, public health metrics, structured 5xx alert logs, and regression coverage without recording request bodies or secrets.
- [x] API test run passed 133 with 12 Mongo-only skips; typecheck and lint passed. Docker/Mongo and external alert delivery were not run.
- [ ] Durable metrics, uptime monitoring, ledger-mismatch scheduling and deployment alert integration remain open.

## M10-10 runbook and guides — 2026-12-28

- [x] Added local operations runbook plus concise admin and partner guides covering safe start, migrations, rollback, secret rotation, bootstrap and support triage.
- [x] Documentation validation passed; no secrets, domains or credentials were added.
- [ ] Deployment-specific review, production runbook validation and UAT remain open.

## M10-11 UAT and production seed checklist — 2026-12-28

- [x] Added a 20-scenario owner-run staging UAT script and a gated production-seed checklist with no invented commercial/legal values or credentials.
- [x] UAT document validation passed; actual staging UAT and production seed were not run because Docker/Mongo is unavailable and owner-approved values are not supplied here.
- [ ] Owner UAT dispositions, production seed and release evidence remain open.

## M10-12 go-live checklist — 2026-12-28

- [x] Added an evidence-driven go-live checklist and a localhost-only smoke harness that refuses non-local targets.
- [x] Checklist validator passed; no deployment, cut-over, production credential or domain action was performed.
- [ ] HTTPS, Atlas, backup restore, penetration test, owner UAT, production seed and cut-over remain open.

## C1 security checklist — 2026-12-28

- [x] Added OWASP-oriented evidence checklist and static regression validation for headers, upload limits/signatures and external-test status.
- [x] Security validator passed; API lint passed. `pnpm audit --json` and
      `pnpm audit --offline --json` were attempted but did not return locally, so the
      dependency audit is not run. Staging probes, malware scanning, TLS/CSP/HSTS and
      penetration test remain unrun.
- [x] Focused security/permission tests passed 4/4 and the API unit suite passed
      133 with 12 Mongo-only skips; no Mongo or staging result is claimed.
- [x] API production and test typechecks passed; this does not replace the
      unrun dependency audit or external security review.
- [x] API production build passed locally; no deployment or runtime security
      environment was exercised.
- [x] Root typecheck passed across API, shared and web packages. Root unit tests
      were started but did not complete locally, so no full-suite test pass is claimed.
- [x] Shared tests passed 37/37. The isolated web test suite was started but did
      not complete locally; no web-suite pass is claimed.
- [x] Web suite diagnosis completed: the single web test file passed 41/41 in
      124.9s with a 300s watchdog; the prior 45s watchdog was insufficient. No test
      or product code was weakened.
- [ ] Docker/Mongo security checks and dependency-audit result remain unavailable;
      staging, TLS/HSTS/CSP, malware scanning and penetration testing remain owner actions.

## C1 owner-run verification — 2026-12-29

- [x] Isolated `crm-gated` Compose health, migrations, Mongo authorization probe,
      HTTP health/site checks and full Playwright (79/79) passed after a test-only
      invoice-status locator correction.
- [x] Dependency advisory reviewed: one moderate MongoDB driver finding, no high or
      critical findings; no compatible Mongoose-supported upgrade or safe override exists.
- [ ] API integration workflows from the production image, staging/TLS/malware/
      penetration checks and release owner actions remain open.
- [ ] A disposable real-Mongo integration attempt was blocked by the production
      image omitting `tsx`; no primary data was used or modified.
- [x] Temporary dev-dependency image rerun passed all API integration workflows
      28/28 against a disposable database after the `RequestMetrics` DI fix; API
      typecheck and root lint passed.
- [x] Rebuilt isolated API and verified all four security headers through the
      local proxy; production transport and external security checks remain open.
- [ ] Local HTTPS handshake failed and no malware/security scanner is installed;
      Atlas probes and independent penetration testing remain owner actions.
- Follow-up isolated-stack verification was not run because Docker socket access
  was denied at `unix:///Users/admin/.docker/run/docker.sock`.

### C1/C2/C3 follow-up verification — 2026-12-29

- Docker access was available for this run: the isolated `crm-gated` services
  were healthy and disposable Mongo integration passed 28/28.
- The gated proxy is HTTP-only by explicit `APP_DOMAIN=:80`; HTTP health passed
  and the HTTPS probe failed with curl exit 35. Production TLS/HSTS/CSP remains
  unverified.
- Reminder/quota unit checks passed 8/8 and the mock 2FA profile check passed
  1/1. CSV import/export, invite quotas, KYC expiry automation and real API 2FA
  reset remain deferred or not implemented by the recorded scope.
- The 50,000-order benchmark passed in disposable Mongo at 37.48ms with
  reconciliation true. Backup configuration tests passed 2/2; no archive or
  restore drill ran. C1 owner actions remain open; C2 has benchmark evidence and
  C3 remains test-data/configuration only.

### C2/C3 follow-up — 2026-12-30

- Current-source migrator rebuild and migrations `202612280049`/`202612280050`
  passed; the dashboard compound index is present. Mongo explain succeeded in
  26ms with zero document fetches for the 50,000-order aggregation.
- A disposable two-document dump/restore round trip passed with
  `restore_count=2`; no volume deletion or production data access occurred.
- The complete web suite passed 41/41 in 127.7s after narrowed 21/21 and 20/20
  runs demonstrated that the earlier interruption was not a test hang.

### C2/C3 additional local evidence — 2026-12-30

- Three independent disposable 50,000-order benchmark repetitions passed and
  reconciled at 38.34ms, 34.39ms, and 37.17ms. This is local fixture evidence,
  not a production load test.
- Encrypted synthetic Mongo dump/decrypt/restore passed with
  `encrypted_restore_count=3` using separate disposable source and target
  databases. Backup wrapper tests passed 2/2; storage and scheduled backup
  checks remain unrun.

### B7 customer CSV follow-up — 2026-12-30

- Added partner-scoped customer CSV import/export using existing customer
  fields. Import caps at 5,000 rows, reports validation errors, skips duplicate
  mobile numbers, rejects formula-like cells, and audits both actions.
- CSV unit tests passed 3/3; API lint and typecheck passed. Real-Mongo HTTP
  workflow evidence for the new endpoints remains pending after rebuilding the
  API image.
  2026-12-30: C2 local synthetic load harness completed with 20 concurrency, 100 requests, p95 260.69ms and 0% errors. C3 non-zero encrypted Mongo restore matched ledger counts/totals and wallet balances in new databases. Added the 30-case owner UAT checklist for C4; UAT remains unrun.
  2026-12-30: Current verification reran the API suite (138 passed, 14 skipped, 0 failed). Web tests did not complete within 30 seconds; Playwright could not start its configured server because binding port 3100 returned EPERM. Browser, responsive/accessibility, and real-Mongo suites remain unrun in this pass.
  Real-Mongo disposable workflow invocation was attempted but failed at the image entrypoint (`Cannot find module '/app/pnpm'`), so it is not counted as workflow evidence.
  2026-12-30: Full isolated Playwright against the local proxy passed 79/79 with elevated Chromium permissions; route responsive/accessibility audit passed 4/4. Direct web unit execution passed 41/41. Disposable B2 real-Mongo harness still timed out before producing a result.
  Follow-up isolated B2 run with a 30-second test timeout diagnosed Mongo code 13 (`not authorized`) on the randomized `crm_test_b2_*` database; local test identity provisioning does not permit the test's per-run database. CSV real-Mongo evidence remains similarly blocked.
  Rerun of B2 and CSV in disposable containers confirmed 0 passed and 2 setup failures (Mongo code 13 on randomized test databases); no HTTP assertions ran.
  2026-12-30 disposable authenticated project: B2 and CSV passed 2/2 test cases; remaining real-Mongo suites passed 29/29. Health readiness remains 0/1 (HTTP 500), isolated from the passing workflows. Earlier 13e6bdb/6265ab7 used a test-capable identity; the crm-gated app identity did not authorize randomized databases.
  Health 500 diagnosis: `HealthController` observed global Mongoose readyState != 1 during the request despite test setup connect; recorded as disposable-runner lifecycle evidence without weakening tests or changing product code.
  Runtime health smoke passed before and after an isolated API restart (HTTP 200 through port 18080). Added the pending M8-07 owner review guide and password-safe UAT startup guidance; owner UAT remains unrun.

2026-12-30: Fixed the disposable health integration setup. The HTTP 500 was
caused by the later KYC-field assertion lacking test-only `FIELD_ENCRYPTION_KEY`
material, not by the health controller; the test also now waits on the real
health endpoint condition while retaining `.status === 200`. The isolated
authenticated run passed 1/1. `docs/M8-07_OWNER_REVIEW.md` remains pending
owner review; UAT and external owner-action checks remain unrun.

2026-12-30: Wallet API-mode completion: added partner-scoped ledger statements
with bounded type/search filters and partner-isolation HTTP coverage; partner
wallet now renders live statement loading, empty/error states and page CSV export.
Focused real-Mongo HTTP wallet test passed 1/1, API and web typechecks passed,
and `pnpm exec playwright test e2e/partner-wallet-live.spec.ts --workers=1`
passed 5/5. No ledger, balance, or approval semantics changed.

2026-12-30: Order GST snapshot tests pass 4/4. Submission now snapshots the
GST-exclusive taxable price, rate, state codes, split tax and GST-inclusive
hold total in local/test mode; commission remains based on taxable price.

2026-12-30: Added partner/admin private order-document routes with metadata
validation, size limits, partner isolation and no public URL response. The
disposable HTTP test is present but awaits `MONGODB_TEST_URI` execution.

2026-12-30: M10-04 team API/screen slice completed locally. Added scoped partner
team list/invite/update routes with bounded staff permissions, duplicate handling,
owner protection, identity disable and password-reset email outbox creation.
Unit tests passed 2/2; disposable real-Mongo HTTP test passed 1/1; API typecheck
passed. Partner invite and email delivery remain separate evidence items.
