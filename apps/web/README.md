# Web application

Responsive Next.js portal with public, partner, and admin route groups.

## Frontend demo foundation

- Run the mock-only site from the repository root with `make demo` (default URL `http://localhost:3000`); it starts only the Next.js web server and requires no Docker, MongoDB, Redis, API, or external services. The equivalent package command is `pnpm --filter @franchise-crm/web dev`.
- Mock mode is the default. Set `VITE_API_MODE=http` before starting Next.js to send browser calls to the real `/api` endpoints; the API client keeps the same transport surface.
- `src/api/client.ts` contains typed domain methods. `src/lib/api-client.ts` routes them through either HTTP or the mock transport in `src/lib/mock-adapter.ts`.
- Shared Mongo record Zod schemas and inferred types live in `@franchise-crm/shared`; `src/lib/contracts.ts` re-exports frontend view types.
- Fixtures for roles, partners, orders, services, wallet requests, immutable ledger entries, payouts, customers, tickets, KYC, notifications, and audit events live in `src/lib/demo-fixtures.ts` and `src/lib/demo-business-fixtures.ts`. Mutations persist in browser localStorage; use **Reset demo data** to restore the initial state.
- Mock requests simulate 200–500 ms latency and a 1% error rate; set `franchise-crm-mock-error-rate` in localStorage to `0` for deterministic checks. Demo credentials and codes stay local to the mock transport.
- Brand defaults live in `src/lib/brand.ts`. Shared route-group shells live in `src/components/app-shell.tsx`; the light theme and responsive base styles live in `src/app/globals.css`.
- Switch from the mock transport with **Use live API** in the header.

## Partner growth demo flows

- `/partner/orders/new` is the dedicated order-entry route, linked from the partner dashboard and order book. `/partner/orders` lists orders within the signed-in partner's hierarchy and opens `/partner/orders/[id]` for the timeline, private document metadata, and query replies. The admin order queue opens the same detail panel while retaining its assignment, status, and upload actions. These screens use demo data.

- `/partner/leads` creates consent-recorded leads, scopes them to the partner subtree, and follows `new → contacted → qualified → won`; `lost` is available from every active stage and `won`/`lost` are terminal.
- `/partner/customers` lists customers in the signed-in partner's hierarchy and opens a detail view with matching seeded order/service history and scheduled reminders. Partners can schedule future reminders from the detail view. On `/partner/leads`, staff can schedule dated follow-ups and convert a qualified lead only when contact consent is recorded; conversion reuses an existing partner customer on repeat requests. Customer and lead detail/actions return scoped not-found responses for records outside the actor's partner tree. Both screens expose loading, retry/error, and empty states. These workflows are demo-only in the mock adapter and are not evidence of Mongo-backed customer/lead APIs or a production reminder scheduler.
- `/p/[slug]` submits through the mock API. The hidden honeypot is silently discarded, consent is required, and the mock returns the standard `{ code, message }` error with `RATE_LIMITED` after the per-IP or per-slug limit. Public leads are assigned to the lead-page owner.
- `/partner/learn` reads published lesson and marketing records from the mock content catalog. Admins can update the three seeded quiz-course titles and lesson text; the quiz questions stay in the translation catalog. Additional published lessons appear as reading cards, and published marketing items download as text files. Completion and quiz scores are saved per demo account; 80% is required for each quiz and the certificate can be issued once after the three quiz courses pass. Loading, retry/error and empty states are provided.
- `/partner/tools/invoice` saves partner-scoped clients and invoice history, issues gapless per-partner numbers per April–March financial year under concurrent mock requests, and uses shared integer-paise Money/GST calculation. It supports browser printing; PDF generation is not part of the mock.
- `/partner/wallet` shows the partner balance and ledger, accepts top-up requests with payment date, bank reference, and a PDF/JPEG/PNG proof up to 10 MB, and lists request status and rejection notes. Proofs in mock mode are represented by private object-key metadata and are never exposed as public URLs.
- `/admin/wallet-requests` reviews and approves or declines top-ups; decline requires a reason. Approval appends one credit and is protected against repeat approval or a previously approved bank reference. `/admin/ledger` supports search, type filtering, CSV export, and permission-gated audited adjustments in integer paise.
- `/partner/commissions` shows per-order earnings, available commission after existing payout commitments, and payout history. Partners can request an integer-paise withdrawal above the configured minimum. `/admin/commissions` edits percentage or flat rules by partner tier, service, plan, and optional upline level; the preview chooses the most specific matching rule, then the newest. `/admin/payouts` edits the minimum (seeded demo default ₹50), batches requested payouts, exports a bank-transfer CSV, and records a bank reference when staff marks a batched payout paid. These are browser mock workflows: no bank transfer or commission ledger posting occurs; TDS remains disabled pending the accountant's policy decision.
- `/apply` validates territory availability, retains applicant details and private KYC metadata, and requires the demo email-verification action before the application appears in the review queue. `/admin/applications` searches and filters applications, previews KYC files through the authenticated mock download path, and can request information, reject with a reason, or approve with an eligible parent. Approval creates one pending-payment partner and records an audit event.
- `/admin/partners` searches and filters the seeded partner tree, shows hierarchy and downline context, supports audited suspend/reactivate and 2FA-reset actions, and stores only masked mock KYC field results. Private KYC previews are fetched through the authenticated API adapter and are not public links. Assigning a plan to an individual partner remains part of the future onboarding/billing workflow.
- `/partner/support` (with `/partner/tickets` retained as an alias) creates partner-scoped support requests and shows searchable, status-filtered conversations. Partners with `tickets.manage` can add messages; `/admin/tickets` is restricted to administrators and provides a searchable queue, per-ticket conversation, replies, and audited status changes. Ticket replies and status are local demo data; SLA timers, notifications and the backend support API are future B9 work.
- `/admin/reports` reads permission-checked demo aggregates for order count/value by status, completed orders, partner totals and active partners. Switch between order-status and partner-activity tables and export the selected report as CSV. Values are aggregated across the full current mock dataset; gross order value is recorded order totals, not recognized company revenue. This is demo data, not a Mongo-backed financial report.
- `/admin/content` manages seeded lessons, partner announcements, and marketing-kit text downloads. Content managers can edit items, create announcements and downloads, publish, move items back to draft, or archive them without hard deletion. Only published lessons and marketing items appear in `/partner/learn`; published announcements appear in partner notices. Changes are audited in mock data. These records are local only: quizzes remain fixed in the message catalog and no uploaded media, content approval workflow, or production notification is provided.
- `/admin/settings` edits GST details, invoice prefix/format, three email templates, and first-response/resolution SLA defaults; validation and audit events run in the mock adapter. No email is sent and no SLA clock runs. `/admin/audit` filters mock audit events by actor ID, record text, date range, and search term. `/admin/users` creates demo account rows, assigns a matching partner/admin role, and toggles enabled status; submitted passwords are not stored and these local rows do not create real login accounts. Role assignments update the demo user list, while seeded demo login permissions continue to come from the fixed account fixtures. User and settings writes are audited demo actions.
- `/plans` reads active plan records from the mock adapter and links each tier to `/apply`. `/admin/plans` lets a plans manager create, edit, activate, and deactivate demo plans with integer-paise price bands and ID quotas. Seeded values are samples pending the owner's production pricing and quota decision; admin changes are audited in demo data.
- `/services` now reads active service records from the public mock catalogue, grouped by category, and shows required documents and typical turnaround while keeping internal costs private. `/admin/services` manages category, partner base price, internal cost, GST, required documents, turnaround, and activation with validation and audit entries. `/admin/forms` provides a permission-gated per-service field editor; each save appends a new demo form version. Supported field types are short/long text, number, email, phone, date, select, and checkbox. Form publication remains demo-only and is not connected to order entry until the later service/forms backend milestone.
- All new flow copy is in `src/messages/en.json`; mock data resets with **Reset demo data**.

## Public entry points

- `/` public home page.
- `/partner` and `/admin` portal entry points.
- `/login` partner sign-in placeholder and `/admin/login` separate admin sign-in placeholder.

## Client demo run sheet

1. Run `make demo` from the repository root. Confirm the browser address is `http://localhost:3000` and leave the API mode set to **Mock demo**.
2. Start at `/`, show the active service catalogue grouped by category and the partner plans, then submit a sample application at `/apply`. Use the generated status link to show the applicant-side progress page.
3. Open `/admin/login`, choose the partner review staff shortcut, enter any non-empty password and demo authenticator code `123456`. In Applications, review a seeded case and use the available review action.
4. Sign in at `/login` as the master distributor. The dashboard summarizes wallet, orders, and support. Visit Services to place a sample customer order, then Wallet to submit a top-up request.
5. In Leads, add a prospect with consent and move it through the pipeline. In Learning and marketing kit, mark a module complete and download an outreach template.
6. Open Invoice builder, calculate both local and inter-state GST examples, and print the draft preview. In Lead pages, create and publish a page, open its public link, and submit a sample enquiry; confirm the result appears in Leads.
7. Show Customers, Support, Team, Notices, Commissions, and Payouts. Use the search and notification controls in the portal header.
8. Return to the admin workspace to demonstrate the order queue, service create/edit/activation at `/admin/services`, a versioned service form at `/admin/forms`, top-up approvals, report CSV download, and audit trail. Finish by choosing **Reset demo data**.

The demo accounts, simulated actions, and boundaries are documented in the repository's `docs/DEMO.md`. Invite email, 2FA, payments, tokenized customer links, and document storage shown in mock mode are browser simulations.

## Invariants

- The browser calls the API; it never connects directly to MongoDB.
- Admin and partner pages use separate layouts and sign-in entry points.
- All user-visible strings belong in `src/messages/en.json` for translation readiness.

## Checks that protect the application

`pnpm --filter @franchise-crm/shared test`, `pnpm --filter @franchise-crm/web test`, `pnpm lint`, `pnpm typecheck`, `pnpm build`, and the focused mock Playwright suite cover the shared rules, fixture schemas, transport permissions, portal behavior, and public flows. The API-backed part of `make check` requires the existing local Docker/Mongo stack.
