# Progress

Task status and commit evidence are maintained in [ROADMAP.md](ROADMAP.md). Historical task notes and prior milestone checklists remain in [MILESTONES.md](MILESTONES.md) for reference.

## Verification status

| Item                               | Last verified (date, who, how)                                                                     | Status                              |
| ---------------------------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------- |
| Lint, typecheck, unit tests, build | 2026-11-26, Codex, `make check`; all passed                                                        | Verified                            |
| Mongo integration                  | 2026-11-26, owner-run `make api-test`; repository scoping and parallel gapless invoice test passed | Verified (owner-reported)           |
| Authorization probe                | 2026-11-26, owner-run `make mongo-probe`                                                           | Verified (owner-reported)           |
| Migration application              | 2026-11-26, owner reports billing migration applied                                                | Verified (owner-reported)           |
| Playwright/browser                 | 2026-11-26, owner-run, 5/7 before A0d; current retest blocked at server bind                       | Unverified (owner-reported failure) |
| Responsive 375/768/1280            | Historical aggregate 35-route sweep recorded; route membership/current state not evidenced         | Unverified                          |
| Accessibility                      | No recorded run                                                                                    | Unverified                          |
| Local server/site reachability     | Not checked in the 2026-11-26 run                                                                  | Unverified                          |
| Web container health/shared import | 2026-11-26, owner reports unhealthy before A0d due shared build `tsconfig.json` missing            | Failed before A0d (owner-reported)  |

Last check limitation: Docker could not access `/Users/admin/.docker/run/docker.sock` (`permission denied`).

2026-11-26 A1 dashboard changes: `make check` passed lint, typecheck, unit tests (web 16/16, shared 17/17, API 17 passed/2 Mongo-only skipped), and builds; Docker denied access at API integration. Browser and responsive checks were not run.

2026-11-26 A0c: owner reports `make api-test` passed repository scoping and gapless parallel invoice numbering, `make mongo-probe` passed, and billing migration applied. These owner-run checks were not repeated here. Web container is unhealthy and Playwright is not yet green. The web build/dev/start and Playwright self-hosting changes are described in A0c; validation below must reflect actual execution.

**A0c checks by Codex, 2026-11-26:** `pnpm --filter @franchise-crm/web build` passed and visibly ran the shared package build before Next.js. `pnpm lint`, `pnpm typecheck`, and web tests passed (17/17). `make up-dev` could not start because Docker access was denied at `/Users/admin/.docker/run/docker.sock`. The Playwright command's configured `webServer` ran shared and web builds successfully, then production server startup failed to bind port 3100 (`EPERM`); no browser test ran. GET `/` health response remains unverified here. Exact owner commands: `make up-dev`; then `BASE_URL=http://127.0.0.1:3100 pnpm exec playwright test e2e/frontend-demo-public-auth.spec.ts --workers=1`.

**A0d, 2026-11-26:** Owner reports `make api-test` and `make mongo-probe` passed and the billing migration was applied. Before this task owner reported web unhealthy because the dev Compose service ran the shared `predev` build without the shared source volume; owner Playwright was 5/7. Both lead error contexts show the success status and created lead, plus one empty `role=alert` outside `<main>` (Next's route announcer), not an app error. The assertion now checks `main [role="alert"]`. Docker dev builds shared in the Dockerfile `shared-builder` stage and starts Next directly; Playwright now starts the same standalone server output as production.

**A0d checks by Codex, 2026-11-26:** `pnpm lint`, `pnpm typecheck`, web tests (17/17), and web production build passed. `make up-dev` could not run because Docker socket access was denied. Playwright's shared/web builds and standalone asset staging ran, but server bind failed with `listen EPERM` on port 3100; no browser tests ran. Container health and GET `/` remain unverified.
