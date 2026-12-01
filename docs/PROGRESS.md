# Progress

Task status and commit evidence are maintained in [ROADMAP.md](ROADMAP.md). Historical task notes and prior milestone checklists remain in [MILESTONES.md](MILESTONES.md) for reference.

## Verification status

| Item                               | Last verified (date, who, how)                                                                                                                            | Status                                        |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Lint, typecheck, unit tests, build | 2026-12-01, Codex, `pnpm lint`, `pnpm typecheck`, `pnpm exec turbo run test --force`, `pnpm build`; API 76 pass/10 Mongo skipped, shared 32/32, web 41/41 | Verified locally; Mongo cases skipped         |
| Mongo integration                  | 2026-12-01, Codex, M5-01 integration test skipped because `MONGODB_TEST_URI` is unset; Docker socket inaccessible                                         | Unverified for M5-01                          |
| Authorization probe                | 2026-12-01, Codex, not run; Docker socket inaccessible                                                                                                    | Unverified for this task                      |
| Migration application              | 2026-12-01, Codex, `node --check apps/api/migrations/202612010023-service-catalogue.js`; migration not applied                                            | Syntax verified; Mongo application unverified |
| Playwright/browser                 | 2026-12-01, Codex, focused one-worker order flows; 2/2 with configured standalone webServer and Chromium                                                  | Verified for focused M5-01 flows              |
| Responsive 375/768/1280            | 2026-12-01, Codex, no responsive route sweep in M5-01                                                                                                     | Unverified for M5-01                          |
| Accessibility                      | 2026-12-01, Codex, no comprehensive audit; focused flow assertions only                                                                                   | Unverified beyond focused flow                |
| Local server/site reachability     | 2026-12-01, Codex, standalone server ran as Playwright `webServer`; no separate HTTP/health check                                                         | Verified only during Playwright               |
| Web container health/shared import | 2026-12-01, Codex, Docker daemon socket denied                                                                                                            | Unverified                                    |

Last check limitation: Docker could not access `/Users/admin/.docker/run/docker.sock` (`permission denied`).

## 2026-12-01 — M5-01 services/forms API and dynamic order form

- Added shared service/category/form contracts and validation; NestJS catalogue routes; global Mongo catalogue models and migration; permission-gated admin service/form operations with audit records; and partner-only published-form reads. Repository code documents why global catalogue configuration is not actor-scoped. The partner demo order form loads and validates the current immutable form version and sends its answers/version with the order request.
- `pnpm lint`, `pnpm typecheck`, `pnpm build`, and `pnpm exec turbo run test --force` passed. Totals: API 76 passed, 10 Mongo-only skipped; shared 32/32; web 41/41. `node --check apps/api/migrations/202612010023-service-catalogue.js` and `git diff --check` passed.
- Focused Playwright command `pnpm exec playwright test e2e/frontend-demo-public-auth.spec.ts --workers=1 --grep 'partner can create an order from the dedicated route|partner places an order'` passed 2/2. The first focused attempt was 1/2: an ambiguous locator filled a different service card than the one submitted. Scoping the flow to the named Utility bill payments card fixed the test, and the rerun passed. The standalone production web server and Chromium ran under Playwright and shut down afterward.
- Docker/Compose and real-Mongo migration/integration checks did not run: Docker socket access was denied and `MONGODB_TEST_URI` was unset. No database migration was applied. There was no standalone server/health request, responsive width sweep, or comprehensive accessibility audit. Local data and named volumes were not changed; `.env` was not read.
- Release follow-ups: owner-approved live service names/prices are still required before production catalogue rollout; current demo amounts are illustrative. Confirm whether production requires a separate form approval/publish stage. M6 order persistence must validate and retain the selected form version and submitted answers.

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
