# Project status

The project is a working foundation plus a substantial frontend demonstration. It is not yet a complete CRM release.

## What exists

- The Next.js demo includes public application and sign-in flows, admin operations screens, and partner dashboard, orders, wallet, customers, leads, commissions, tickets, learning, profile and tools screens. Demo data is seeded and mutations use the local mock adapter. Several SPEC routes are absent or use aliases; see `ROADMAP.md`.
- A2a adds the dedicated partner new-order route and links it from the dashboard/order list. A2b adds scoped order details with timeline, private document metadata, partner query response, and an admin detail panel. These order screens remain demo-backed.
- A1 dashboard work adds direct admin summary links, partner dashboard retry and empty-order guidance, with mock API seed coverage. Browser verification is still pending.
- The NestJS API has real identity/session/permissions/audit behavior, partner application and KYC workflows, partner management and scoped hierarchy reads, plus billing models and invoice-numbering code. The M3-01 Mongo concurrency and isolation acceptance tests have not run in this environment. Wallet/ledger, catalogue/orders, customers/leads, commission, support/reporting/content and partner tools are not yet real backend features; screens in those areas remain demo-driven.
- MongoDB/Mongoose is the system of record. Redis supports sessions and queues. Local object storage is RustFS. The API uses controller/service/repository layers; the repository scope guard protects partner-owned model queries.

## Repository map

```text
apps/web/       Next.js public, partner and admin demo UI
apps/api/       NestJS API, migrations, workers and tests
packages/       shared schemas, permissions, money and config
docs/           specification, architecture, decisions and plans
ops/            Compose, proxy and local infrastructure configuration
```

## Verification

- Owner-reported 2026-11-26 before A2: all 9 `make up-dev` containers healthy and the Playwright public/auth suite passed 7/7 after A0d. These are owner results, not rerun in this task. The owner also reports `make api-test`, `make mongo-probe`, and the billing migration passed/applied; not rerun here.
- Owner reports the web was unhealthy before A0d because the development image's shared-build hook ran without `packages/shared/tsconfig.json`; owner Playwright was 5/7. A0d mounts a Docker-built shared package into the dev target, uses standalone production startup for Playwright, and limits the lead alert assertion to the app's `<main>`.
- A0d local lint, typecheck, web tests (17/17), and production web build passed. Docker denied `make up-dev`; standalone server bind failed with sandbox `EPERM`, so HTTP health and Playwright remain unverified. Owner should run `make up-dev`, then `BASE_URL=http://127.0.0.1:3100 pnpm exec playwright test e2e/frontend-demo-public-auth.spec.ts --workers=1`.

- A0b fix (2026-11-26): lead submit now retains its form reference before awaiting the demo API, preventing the success path from reading React's cleared `event.currentTarget`. Mock unit tests and lint/typecheck pass. Playwright remains unverified because Chromium launch is denied by the sandbox (`bootstrap_check_in org.chromium.Chromium.MachPortRendezvousServer`).

- Latest recorded `make check` (2026-11-26): lint, typecheck, unit tests and web/API builds passed. API unit tests: 17 passed, 2 Mongo-only skipped. Docker denied access at `make api-test`, so Mongo integration and the authorization probe did not run.
- Playwright, local server reachability, responsive checks and accessibility checks: **unverified** for the current branch state. Historical aggregate results are documented, but route membership/output is incomplete.
- A2a local checks (2026-11-26): web mock tests 18/18, web lint, web typecheck, and production web build passed. The focused Playwright attempt for the new-order and partner-invitation flows could not start because the sandbox denied binding the standalone web server (`listen EPERM 0.0.0.0:3100`). Docker/site, browser assertions, responsive and accessibility checks were not run here. Owner-reported 7/7 predates these A2 routes.
- A2 event-handler audit: handlers in `partner-workspace.tsx`, `partner-growth-tools.tsx`, and `public-lead-capture.tsx` now capture the form element before awaiting and reset through that saved reference. `current-user.tsx` reads `currentTarget` synchronously before the first await; the admin service form constructs `FormData` synchronously in its submit callback. Focused end-to-end assertions cover order, top-up, customer, ticket, staff invite, lead, invoice client, lead-page creation, public lead capture, and partner invite success without an app alert.
- A2b local checks (2026-11-26): web mock tests 19/19, web lint, web typecheck, and production web build passed. The focused Playwright detail-flow attempt (`BASE_URL=http://127.0.0.1:3100 pnpm exec playwright test e2e/frontend-demo-public-auth.spec.ts --grep 'order detail|operations query' --workers=1`) could not start because the sandbox denied binding the standalone server (`listen EPERM 0.0.0.0:3100`). Docker/site, browser assertions, responsive and accessibility checks remain unverified here; Mongo was not used for this mock-only frontend work. Owner-reported 9 healthy containers and 7/7 Playwright cases predate A2.
- Owner-reported A2 Playwright results (2026-11-26): first one-worker run was 7/11; second was 6/11. Failures were the order-details link locator's case mismatch; a query test navigating before partner login finished (detail returned 401); invoice number matched both status and table cell; partner invite could submit its fallback tier before identity loaded; and `/admin/tickets` overflowed at 375px on the second run. The tests now use a case-insensitive order locator, wait for partner navigation, target the invoice history cell, and assert the eligible invite tier. The invite form is disabled until the tier loads. The admin table wrapper is width constrained and the admin page clips horizontal overflow while retaining its table scroller.
- A2 verification follow-up (2026-11-26): elevated local Playwright execution exposed two remaining defects after the previous fix commit: the admin detail panel had no visible “Order details” heading, and the query-success notice overlapped the loading status during refresh. Added the admin heading and now show the success notice after detail refresh; the test asserts that specific notice. Focused rerun passed 2/2. Full command `BASE_URL=http://127.0.0.1:3100 pnpm exec playwright test e2e/frontend-demo-public-auth.spec.ts --workers=1` passed 11/11 in 2.3 minutes. The first route-sweep test passed at 375/768/1280 px, with no horizontal overflow, unlabeled buttons, console errors, or page errors across the scanned routes. Playwright started its configured standalone web server. Docker Compose and Mongo were not run in this follow-up; the owner previously reported 9 healthy containers before A2. No separate comprehensive accessibility audit was run; only the route-sweep button-name check ran.
- A3 wallet (2026-11-26): partner requests now include payment date and private proof metadata; admin review requires a rejection reason and only posts a ledger credit once; ledger search, type filtering, CSV export, and audited integer-paise adjustments are available. `/admin/wallet-requests` is the roadmap route; `/admin/wallet/topups` remains an alias. `pnpm lint`, `pnpm typecheck`, web tests (22/22), and web build passed. Full one-worker Playwright passed 12/12, including the wallet upload/reject/adjust scenario; the route sweep checked 375/768/1280 px with no overflow, unlabeled buttons, console errors, or page errors. `make check` passed local lint, typecheck, tests (shared 17/17, API 17 passed/2 Mongo-only skipped, web 22/22), and builds, then stopped at `make api-test` due Docker socket permission denial; Mongo integration and `mongo-probe` did not run. Proof handling is simulated in the frontend mock: only private object-key metadata is kept, and real storage/API integration is still a later backend task. The route sweep's button-name check ran; comprehensive accessibility audit is unverified.
- The M3-01 migration was applied to the owner's development database per the owner report above. Staging identity/probe/demo and Atlas IP restrictions remain deferred before release.

## Top risks

1. Mongo-backed invoice concurrency and cross-partner integration acceptance remains unverified.
2. Wallet/ledger money movement is not implemented; it needs transaction and owner line review.
3. The demo route gaps and browser evidence need an explicit route-by-route pass.
4. Several APIs/screens are mock-only, so the demo is not evidence of production behavior.
5. Staging authorization, restore, UAT and release checks remain outstanding.
