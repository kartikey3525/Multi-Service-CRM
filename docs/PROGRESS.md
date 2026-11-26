# Progress

Task status and commit evidence are maintained in [ROADMAP.md](ROADMAP.md). Historical task notes and prior milestone checklists remain in [MILESTONES.md](MILESTONES.md) for reference.

## Verification status

| Item                               | Last verified (date, who, how)                                                                     | Status                    |
| ---------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------- |
| Lint, typecheck, unit tests, build | 2026-11-26, Codex, `make check`; all passed                                                        | Verified                  |
| Mongo integration                  | 2026-11-26, owner-run `make api-test`; repository scoping and parallel gapless invoice test passed | Verified (owner-reported) |
| Authorization probe                | 2026-11-26, owner-run `make mongo-probe`                                                           | Verified (owner-reported) |
| Migration application              | 2026-11-26, owner reports billing migration applied                                                | Verified (owner-reported) |
| Playwright/browser                 | Historical aggregate result in archived notes; current route-level run not evidenced               | Unverified                |
| Responsive 375/768/1280            | Historical aggregate 35-route sweep recorded; route membership/current state not evidenced         | Unverified                |
| Accessibility                      | No recorded run                                                                                    | Unverified                |
| Local server/site reachability     | Not checked in the 2026-11-26 run                                                                  | Unverified                |
| Web container health/shared import | 2026-11-26, owner reports web unhealthy; shared package resolution error and GET `/` 500           | Failed (owner-reported)   |

Last check limitation: Docker could not access `/Users/admin/.docker/run/docker.sock` (`permission denied`).

2026-11-26 A1 dashboard changes: `make check` passed lint, typecheck, unit tests (web 16/16, shared 17/17, API 17 passed/2 Mongo-only skipped), and builds; Docker denied access at API integration. Browser and responsive checks were not run.

2026-11-26 A0c: owner reports `make api-test` passed repository scoping and gapless parallel invoice numbering, `make mongo-probe` passed, and billing migration applied. These owner-run checks were not repeated here. Web container is unhealthy and Playwright is not yet green. The web build/dev/start and Playwright self-hosting changes are described in A0c; validation below must reflect actual execution.

**A0c checks by Codex, 2026-11-26:** `pnpm --filter @franchise-crm/web build` passed and visibly ran the shared package build before Next.js. `pnpm lint`, `pnpm typecheck`, and web tests passed (17/17). `make up-dev` could not start because Docker access was denied at `/Users/admin/.docker/run/docker.sock`. The Playwright command's configured `webServer` ran shared and web builds successfully, then production server startup failed to bind port 3100 (`EPERM`); no browser test ran. GET `/` health response remains unverified here. Exact owner commands: `make up-dev`; then `BASE_URL=http://127.0.0.1:3100 pnpm exec playwright test e2e/frontend-demo-public-auth.spec.ts --workers=1`.
