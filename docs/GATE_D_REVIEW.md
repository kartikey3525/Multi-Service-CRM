# Gate D review — B9 completion

Status: blocked; no Gate D acceptance is claimed.

## B9 evidence summary

- M9-01 ticket intake, M9-02 notification centre, M9-03 reports, M9-04 real dashboard data, M9-05 content lessons, and M9-06 company/GST settings are implemented in local task commits.

## Open evidence items

- Real-Mongo migration and HTTP workflows for M9-01–M9-06 were not run in this session.
- Docker/Compose and writable-primary checks were not available in this session.
- Browser, Playwright, responsive, and comprehensive accessibility checks remain unrun for these B9 slices.
- 50,000-order dashboard performance and deployed HTTP evidence remain open.
- Gate D requires explicit owner review and approval; B10 and Phase C remain unauthorized.

## 2026-12-22 observed Gate D run

- Git: `main`, clean before the run, starting at `c14b65b`.
- Docker: reachable (Docker 29.9.3). All listed health-checked services reported healthy; Mongo Express had no health check.
- Mongo: `franchise-crm-db-1` `hello` returned `isWritablePrimary: true`, `setName: rs0`.
- Migrations: `make migrate-dev` passed after two tested compatibility fixes. It applied `202612180042-payout-request-idempotency.js`, `202612180043-payout-batches.js`, `202612180044-payout-settings.js`, and `202612220045` through `202612220048`.
- Real-Mongo API integration: `make api-test` passed 28/28.
- Playwright: `pnpm e2e` ran 78 tests; 64 passed and 14 failed. Failures included `/api/health` returning 404, portal/demo authentication and navigation failures, legacy demo status-route failures, wallet live-flow failures, and admin top-up/settings flow failure. No claim of responsive or accessibility completion is made from this failed run.
- 50,000-order seed/performance benchmark: not run because the required browser gate failed.
- Report/ledger reconciliation on the 50,000-order seeded set: not run because the benchmark was not run.

The failed browser gate is an unfixable-in-this-run blocker for Gate D. Owner decision is required after the failures are investigated; B10 remains unstarted.

## 2026-12-24 remediation preflight and checks

- Git: branch `main`; the expected `b1eb21f` was confirmed before the preflight. The worktree is clean after commit `5e3a5a5` (`B9: record Gate D preflight state`). The pre-existing edit to `202611240004-runtime-role-discovery.js` remains preserved in stash `pre-gate-d migration edit`; it was not edited or committed because the applied state could not be authorized for inspection.
- Docker: socket access was restored through an elevated check. `docker ps` showed the `crm-atlas` API repeatedly restarting/unhealthy with `MongoServerSelectionError`, while the existing `franchise-crm-r1`/`franchise-crm-m1` containers were up.
- HTTP health: `curl -k https://localhost/api/health` returned 502 while the Atlas API was unhealthy. `curl http://localhost:8080/api/health` and `curl http://localhost:8082/api/health` each returned 200 `{"status":"ok"}`.
- Playwright default target: `pnpm e2e` ran 78 tests; 64 passed and 14 failed. The failures were demo/admin navigation, tokenized status routes, public lead capture, demo wallet proof/top-up/report flows, live wallet flows, and `/api/health`/login smoke checks against the standalone mock server. This run is recorded as diagnostic only because its HTTP-mode tests target the standalone server rather than Compose.
- Playwright Atlas target: `BASE_URL=https://localhost pnpm e2e` ran 78 tests; 63 passed and 15 failed. The Atlas API returned 502 during the run and its logs reported repeated `api_start_failed`/`MongooseServerSelectionError`; this is not valid B9 acceptance evidence.
- Playwright local proxy target: `BASE_URL=http://localhost:8080 pnpm e2e` was interrupted after 1 pass, 23 failures, 5 interrupted, and 49 not run. It targeted an already-running stale local web image whose route/API contract did not match the current source; no code change was made from this run.
- Migration checks: `make migrate-dev` failed with `getaddrinfo ENOTFOUND db` because it created a separate default Compose project rather than attaching to the running project. The equivalent `franchise-crm-r1` migrator reached Mongo but failed authentication with `.env.example`; a non-secret probe using the running API's connection variable was denied when reading `changelog`. Migration-applied state for the stashed edit therefore remains unknown.
- Not run: full Gate D browser acceptance against a rebuilt, correctly configured Compose stack; separate responsive-only and accessibility-only sweeps; real-Mongo B9 HTTP workflow acceptance; 50,000-order dashboard benchmark; seeded report/ledger reconciliation. No Gate D approval or B10 start is claimed.
