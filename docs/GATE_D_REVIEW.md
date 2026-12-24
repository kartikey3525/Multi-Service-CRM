# Gate D review — B9 completion

Status: blocked; no Gate D acceptance is claimed.

## Gate D evidence matrix — 2026-12-24

| Check                               | Command run                                                                                                                                               | Result     | Commit tested            | Notes                                                                                                                                                                    |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Git/worktree and stash              | `git status --short --branch`; `git rev-parse --short HEAD`; `git stash list`                                                                             | passed     | `4789a88`                | Clean `main`; `pre-gate-d migration edit` untouched.                                                                                                                     |
| Isolated Compose health             | `docker compose -p crm-gated ... ps`                                                                                                                      | passed     | `4789a88`                | API, web, worker, proxy, Mongo, Redis and storage healthy.                                                                                                               |
| Mongo writable primary              | `docker compose -p crm-gated ... exec db mongosh ... db.hello().isWritablePrimary`                                                                        | passed     | `4789a88`                | Returned `true`; local replica set only.                                                                                                                                 |
| Current-source image rebuild        | `docker compose -p crm-gated ... build --no-cache api web migrator`                                                                                       | passed     | `4789a88`                | API, web and migrator rebuilt successfully from the checkout.                                                                                                            |
| Migrations and seed                 | `docker compose ... --profile migration run --rm --no-deps migrator`; `docker compose ... exec api node apps/api/dist/seed.js`                            | passed     | `4789a88`                | Migrator exited 0; seed reported `seed_complete` and `database: connected`.                                                                                              |
| Full Playwright                     | `BASE_URL=http://localhost:18080 pnpm e2e`                                                                                                                | failed     | `4789a88`                | 65 passed, 13 failed. Failures are legacy/demo status, auth/navigation, wallet proof/top-up, lead capture and authenticator assumptions; no bounded B9 defect confirmed. |
| Responsive 375/768/1280             | `BASE_URL=http://localhost:18080 pnpm exec playwright test e2e/ui-route-audit.spec.ts e2e/frontend-demo-public-auth.spec.ts --grep='fit                   | responsive | dashboards' --workers=1` | failed                                                                                                                                                                   | `4789a88` | 7 passed, 1 failed: the legacy `/status/demo-order-650000000000000000000001` route returns 404. Other 375/768/1280 viewport suites passed. |
| Accessibility/landmarks             | `BASE_URL=http://localhost:18080 pnpm exec playwright test e2e/ui-route-audit.spec.ts --workers=1`                                                        | passed     | `4789a88`                | 4 passed, including landmarks, accessible names, consent flow, retry state and wallet navigation.                                                                        |
| Real-Mongo B9 HTTP probes           | `curl` probes through `http://localhost:18080` for health, public territories and protected support/notification/report/content/settings/dashboard routes | passed     | `4789a88`                | Health/public territories returned 200; protected routes returned 401. Authenticated workflows were not run because credentials were not read.                           |
| 50,000-order dashboard benchmark    | No repository benchmark command exists; no benchmark script was run                                                                                       | not run    | `4789a88`                | No result claimed.                                                                                                                                                       |
| Seeded report/ledger reconciliation | No 50,000-order seed/reconciliation harness exists; no destructive or secret-reading workaround was used                                                  | not run    | `4789a88`                | No result claimed.                                                                                                                                                       |
| Gate D owner approval               | No approval command                                                                                                                                       | not run    | `4789a88`                | Gate D remains blocked; M10 was not started.                                                                                                                             |

## B9 evidence summary

- M9-01 ticket intake, M9-02 notification centre, M9-03 reports, M9-04 real dashboard data, M9-05 content lessons, and M9-06 company/GST settings are implemented in local task commits.

## Open evidence items

- The full browser run still has 13 diagnostic failures, and the dedicated responsive sweep has one legacy status-route failure.
- Authenticated real-Mongo B9 workflows were not run; only non-secret status-code probes were run.
- The 50,000-order dashboard benchmark and seeded report/ledger reconciliation were not run; no benchmark result is claimed.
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

## 2026-12-24 isolated current-source remediation run

- Git: branch `main`, worktree clean before the run at `0f311e6`; the pre-existing `pre-gate-d migration edit` stash was left untouched. The isolated Compose override is `docker-compose.gated.yml`; its credentials and named-volume data are local and ignored.
- Docker/Compose: Docker socket access was restored through an elevated check. The isolated `crm-gated` project used a local MongoDB 8.3 replica set, Redis, RustFS, API, worker, web and proxy with separate named volumes and ports. All seven services were healthy.
- Mongo: `db.hello().isWritablePrimary` returned `true`. Migrations from the empty gated database completed through `202612220048`; the seed command completed with `seed_complete` and `database: connected`. No Atlas or existing local project data was used.
- Build: current-source `api`, `web`, and `migrator` images were rebuilt with `--no-cache` before startup. The web and API containers used the rebuilt images; the web route audit exercised the running gated proxy.
- HTTP: `GET /api/health` through `http://localhost:18080` returned 200 `{"status":"ok"}`. Documented public territory reads returned 200; the availability probe returned 400 for its required query shape. No authenticated B9 workflow was claimed from these bounded smoke probes.
- API tests: the focused B9 name-pattern run passed 127 tests, failed 0, and skipped 12 tests that require `MONGODB_TEST_URI` attached to a test replica set. This is unit/contract evidence, not a substitute for the skipped real-Mongo tests.
- Browser: `BASE_URL=http://localhost:18080 pnpm e2e` ran 78 tests with 64 passed and 14 failed, reproducing the 14 observed failures. The failures are demo/legacy status and wallet flows, stale mock assumptions, and one strict locator collision; no bounded B9 product defect was confirmed, so no product code was changed.
- Responsive/accessibility: `e2e/ui-route-audit.spec.ts` passed 4/4 against the gated stack, including supported viewport rendering, landmarks, accessible lead flow, unavailable-page retry, and wallet navigation. The full 375/768/1280 matrix was not separately rerun because the suite's browser server configuration starts a standalone server; no broader accessibility pass is claimed.
- Not run: the 50,000-order dashboard benchmark, seeded report/ledger reconciliation, and authenticated real-Mongo B9 HTTP workflows. Gate D remains blocked and B10 remains unstarted.

## 2026-12-24 remediation preflight and checks

- Git: branch `main`; the expected `b1eb21f` was confirmed before the preflight. The worktree is clean after commit `5e3a5a5` (`B9: record Gate D preflight state`). The pre-existing edit to `202611240004-runtime-role-discovery.js` remains preserved in stash `pre-gate-d migration edit`; it was not edited or committed because the applied state could not be authorized for inspection.
- Docker: socket access was restored through an elevated check. `docker ps` showed the `crm-atlas` API repeatedly restarting/unhealthy with `MongoServerSelectionError`, while the existing `franchise-crm-r1`/`franchise-crm-m1` containers were up.
- HTTP health: `curl -k https://localhost/api/health` returned 502 while the Atlas API was unhealthy. `curl http://localhost:8080/api/health` and `curl http://localhost:8082/api/health` each returned 200 `{"status":"ok"}`.
- Playwright default target: `pnpm e2e` ran 78 tests; 64 passed and 14 failed. The failures were demo/admin navigation, tokenized status routes, public lead capture, demo wallet proof/top-up/report flows, live wallet flows, and `/api/health`/login smoke checks against the standalone mock server. This run is recorded as diagnostic only because its HTTP-mode tests target the standalone server rather than Compose.
- Playwright Atlas target: `BASE_URL=https://localhost pnpm e2e` ran 78 tests; 63 passed and 15 failed. The Atlas API returned 502 during the run and its logs reported repeated `api_start_failed`/`MongooseServerSelectionError`; this is not valid B9 acceptance evidence.
- Playwright local proxy target: `BASE_URL=http://localhost:8080 pnpm e2e` was interrupted after 1 pass, 23 failures, 5 interrupted, and 49 not run. It targeted an already-running stale local web image whose route/API contract did not match the current source; no code change was made from this run.
- Migration checks: `make migrate-dev` failed with `getaddrinfo ENOTFOUND db` because it created a separate default Compose project rather than attaching to the running project. The equivalent `franchise-crm-r1` migrator reached Mongo but failed authentication with `.env.example`; a non-secret probe using the running API's connection variable was denied when reading `changelog`. Migration-applied state for the stashed edit therefore remains unknown.
- Not run: full Gate D browser acceptance against a rebuilt, correctly configured Compose stack; separate responsive-only and accessibility-only sweeps; real-Mongo B9 HTTP workflow acceptance; 50,000-order dashboard benchmark; seeded report/ledger reconciliation. No Gate D approval or B10 start is claimed.
