# Delivery roadmap — single task tracker

Priority is Phase A (frontend on demo data), then Phase B (backend one feature at a time), then Phase C. Do not skip ahead. MongoDB is primary; Redis is only sessions/queues. Each task is one commit. Tests first. Every API endpoint needs permission and cross-partner scope tests; money is integer paise. Ledger and commission code require owner line-by-line review. Gates: A end B1, B end B4, C end B6, D end B9; do not cross a gate without owner approval. Phase B switches one feature at a time from demo to API only after tests pass.

## Phase A — frontend on demo data

| Task | Screen group and routes (each SPEC §4 route listed once)                                                                                   | State                                                                                                                                                                                                                                                     |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1   | Partner/admin dashboards: `/partner`, `/admin`                                                                                             | [x] Implemented and unit-checked; browser verification pending (`A1` commit below)                                                                                                                                                                        |
| A2   | New order and order detail: `/partner/orders/new`, `/partner/orders`, `/partner/orders/[id]`, `/admin/orders`                              | [x] 11/11 Playwright, responsive sweep and route checks passed; A2 commits below                                                                                                                                                                          |
| A3   | Wallet: `/partner/wallet`, `/admin/wallet-requests`, `/admin/ledger`                                                                       | [x] 12/12 Playwright; 3-width route sweep passed; see `STATUS.md` and `PROGRESS.md`                                                                                                                                                                       |
| A4   | Applications and partner admin: `/apply`, `/admin/applications`, `/admin/partners`                                                         | [x] Mock flow, seeded review/manage actions and A4 Playwright/responsive checks; see `STATUS.md`                                                                                                                                                          |
| A5   | Plans: `/plans`, `/admin/plans`                                                                                                            | [x] Mock-backed public catalogue and admin create/edit/visibility controls; 16/16 Playwright and 3-width route sweep; sample values need owner decision                                                                                                   |
| A6   | Services and form builder: `/services`, `/admin/services`, `/admin/forms`                                                                  | [x] Public catalogue, admin service lifecycle and versioned form builder; full Playwright 18/18 and 3-width route sweeps pass; see `STATUS.md`                                                                                                            |
| A7   | Customers and leads: `/partner/customers`, `/partner/leads`                                                                                | [x] Partner customer history/reminders and consented lead follow-up/conversion; web tests 28/28 and Playwright 20/20 with 375/768/1280 route checks (2026-11-27; see `STATUS.md`)                                                                         |
| A8   | Commissions and payouts: `/partner/commissions`, `/admin/commissions`, `/admin/payouts`                                                    | [x] Partner statements/withdrawals, scoped flat/percentage rules and preview, payout minimum, batch CSV and settlement reference; web tests 30/30, Playwright 22/22, 375/768/1280 sweeps (2026-11-27; see `STATUS.md`)                                    |
| A9   | Tickets: `/partner/support`, `/admin/tickets`                                                                                              | [x] Partner-scoped support conversations and admin queue/replies/status actions; web tests and full Playwright/responsive coverage (2026-11-27; see `STATUS.md`)                                                                                          |
| A10  | Reports: `/admin/reports`                                                                                                                  | [x] All-time order/status and partner activity reports, permissioned CSV exports; web tests 32/32, Playwright 24/24 and 375/768/1280 route sweep (2026-11-27; see `STATUS.md`)                                                                            |
| A11  | Settings and audit: `/admin/settings`, `/admin/audit`, `/admin/users`                                                                      | [x] Mock-backed settings, filtered audit, and user management; web tests and Playwright/browser-responsive evidence in `STATUS.md` (2026-11-27)                                                                                                           |
| A12  | Content and learning: `/partner/learn`, `/admin/content`                                                                                   | [x] Admin-managed learning copy, marketing downloads, and announcements; web tests 36/36, Playwright 25/25, and responsive route sweep; see `STATUS.md` (2026-11-27)                                                                                      |
| A13  | Partner tools/team/profile: `/partner/tools/invoice`, `/partner/tools/lead-pages`, `/partner/network`, `/partner/team`, `/partner/profile` | [x] Partner invoice/lead-page workflows, scoped network performance, editable own-team permissions, business/KYC/bank/2FA/password profile flows; web tests 39/39, A13 Playwright passed; see `STATUS.md` (2026-11-27)                                    |
| A14  | Public pages and auth: `/`, `/login`, `/admin/login`, `/income-calculator`, `/status/[token]`, `/terms`, `/privacy`, `/refunds`            | [x] Public estimate, private-token order tracking, clearly pending legal drafts, and separate partner/admin auth flows; web tests 40/40, A14 Playwright passed, 3-width route sweep passed; full suite retains isolated A6-only failure (see `STATUS.md`) |

The frontend demo foundation/public/auth/admin/partner work is present in commits `2574baa`, `ddfd618`, `b3f5573`, `99402f7`, and `840a29c`; this establishes code presence, not current acceptance. The route audit is in `docs/FRONTEND_PLAN.md` and identified missing routes/aliases. Reconcile A-task completion only with route-specific checks; no frontend task is ticked from aggregate evidence alone.

## Phase B — backend, one feature per task

| Task | Scope; API; collections; required tests; screens switched to API                                                                                                                                                                                                                                           | Done when (from milestone acceptance)                                                                                                                                                                 | State                                                                                                                                                                                |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| B1   | Login and roles. Auth/users/roles/audit endpoints in `docs/API.md`; users, roles, sessions, audit/outbox. Auth/session, TOTP, permission, audit, lockout and isolation tests. Switch login, admin users/roles/audit, partner profile/auth.                                                                 | Bootstrap admin must enroll 2FA; lockout and reset work; every route permissioned; lower role gets 403; admin changes audited before/after. Gate A.                                                   | [x] code present; Gate A owner-accepted; staging deferred                                                                                                                            |
| B2   | Partners and applications. Public applications, admin review, partners/tree/invite, files endpoints; applications, territories, partners, partner_users, KYC docs. Upload signature/size, workflow, permission and subtree tests. Switch apply/review/partner management/profile/network.                  | Applicant verifies, reviewer approves, hierarchy is correct, cross-partner reads denied, suspended partner is blocked, end-to-end reaches pending payment.                                            | [x] implemented subset; invite quotas/reminders/2FA reset deferred                                                                                                                   |
| B3   | Plans and billing. Plans/quotes/invoices/payments endpoints; plans, invoices, payments, number_sequences; test quote bands, GST, duplicate references, activation idempotency and parallel gapless numbering. Switch plans and billing screens.                                                            | Parallel invoice issuing is gapless; correct tax; duplicate reference rejected; activation exactly once; band enforced; full apply-to-login purchase flow.                                            | [ ] M3-01–M3-06 local slices checked; M3-03–M3-06 scope proposals pending owner confirmation; activation idempotency and full purchase flow remain; B3 remains open; see `STATUS.md` |
| B4   | Wallet and ledger. Wallet/top-up/adjustment endpoints; wallets, ledger_entries in `crm_immutable`, topups. Transaction, 100-parallel debit, idempotency, immutability, double approval and reconciliation tests. Switch wallet/admin ledger/top-up.                                                        | No overdrafts; idempotency returns first result; DB rejects ledger mutation; top-up posts once; statement matches ledger; reconciliation detects corruption. Gate B; owner reviews every ledger line. | [ ]                                                                                                                                                                                  |
| B5   | Services and forms. Services/forms/category endpoints; categories, services, form_versions. Shared schema/render/validator, permission and visibility tests. Switch catalogue and dynamic order forms.                                                                                                     | Every release service configured; owner-dependent prices block ordering; catalogue is idempotent; six category tests pass.                                                                            | [ ]                                                                                                                                                                                  |
| B6   | Orders. Orders/status-link endpoints; customers, orders, embedded snapshots, order_events, holds and documents. Test every transition, permissions, isolation, hold/release/conversion, SLA pause and link leakage. Switch partner/admin orders and customer status.                                       | All state transitions pass; low balance blocked; holds settle once; published form versions remain stable; partner isolation and status-link privacy hold. Gate C.                                    | [ ]                                                                                                                                                                                  |
| B7   | Customers and leads. Customer/lead/reminder endpoints; customers, leads, activities, reminders. Import row errors, duplicate conversion, due-once reminders and staff scope tests. Switch partner customers/leads.                                                                                         | 5,000-row import reports row errors; funnel counts match DB; reminders fire once; conversion is idempotent; restricted staff blocked.                                                                 | [ ]                                                                                                                                                                                  |
| B8   | Commissions and payouts. Commission/statement/rule/payout endpoints; rules, commissions, payout requests/batches and ledger. 20+ resolution cases, completion/refund transaction, balance bound and double-pay tests. Switch commission/payout screens.                                                    | Expected credits/reversals; payout bounded and cannot double-pay; partner sees allowed own/downline data. Owner reviews commission code line by line.                                                 | [ ]                                                                                                                                                                                  |
| B9   | Support, reports and content. Tickets/notifications/reports/content/settings endpoints; tickets, messages, notifications, lessons, progress, settings. Permission/isolation, report reconciliation, notification and seeded performance tests. Switch support/report/content/learning and real dashboards. | Ticket notifications work; report totals reconcile; 50,000-order dashboards under two seconds; content targets publish. Gate D.                                                                       | [ ]                                                                                                                                                                                  |
| B10  | Partner tools and release features. Tools/team/settings/public endpoints; invoices, lead_pages, leads, team, settings. GST/numbering, public rate limits/honeypot, team permission subset, legal/public content tests. Switch invoice/lead-page/team/income calculator/public pages.                       | Go-live checklist in SPEC §14 passes.                                                                                                                                                                 | [ ]                                                                                                                                                                                  |

## Phase C — release readiness

| Task | Required outcome                                                                                                                 | State |
| ---- | -------------------------------------------------------------------------------------------------------------------------------- | ----- |
| C1   | Security hardening: rate limits, headers, uploads/scanning hook, dependency audit, OWASP tests and independent penetration test. | [ ]   |
| C2   | Performance: indexes, load tests and roadmap performance targets.                                                                | [ ]   |
| C3   | Encrypted backups, restore scripts and recorded restore drill.                                                                   | [ ]   |
| C4   | Owner staging UAT of at least 20 cases; disposition every finding; seed production plans/services/settings.                      | [ ]   |
| C5   | Production compose, domain/HTTPS, smoke test and cut-over; all deferred Atlas checks complete.                                   | [ ]   |

## Progress checklist

| New task  | Status / evidence                                                                                                                                                                     |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1        | [x] dashboard data tests, retry/empty states, actionable admin summary cards; browser unverified; commit `A1`                                                                         |
| A2a       | [x] new-order route, order-list flow, partner scoping test, async form-handler regression assertions; browser suite passed; commit `35161b6`                                          |
| A2b       | [x] partner detail timeline/documents/query response and admin order detail panel; browser suite passed; commit `7b6a70e`                                                             |
| A2 verify | [x] fixed admin detail heading and overlapping query status; full one-worker Playwright 11/11; commit recorded in status                                                              |
| A3        | [x] wallet, top-up review, immutable ledger mock actions; 12/12 Playwright and 3-width route sweep (prior A3 evidence)                                                                |
| A4        | [x] email-verified applications, private KYC preview, parent-tier approval, partner search/status/2FA/KYC controls; focused Playwright and responsive evidence in `STATUS.md`         |
| A5        | [x] dynamic public plan catalogue and admin plan create/edit/activate/deactivate; integer-paise price bands, quota validation, role gates and audit tests; see `STATUS.md`            |
| A6        | [x] Public services catalogue; audited admin service create/edit/activation; permission-gated versioned form builder; see `STATUS.md`                                                 |
| A7        | [x] Customer service history/reminders and consented lead follow-up/conversion; see `STATUS.md`                                                                                       |
| A8        | [x] Per-order commissions, withdrawal requests, tier/service/plan/upline rules and preview, payout minimum, CSV batch, reference-required settlement; see `STATUS.md`                 |
| A9        | [x] Partner support create/list/reply, admin queue/search/status/reply and audited mock actions; see `STATUS.md`                                                                      |
| A10       | [x] Permission-checked order status/value and partner activity reports with two CSV exports; reconciled against the full demo seed; see `STATUS.md`                                   |
| A11       | [x] Mock settings, audit filtering, and admin user create/role/status actions; tests and browser evidence in `STATUS.md`                                                              |
| A12       | [x] Seeded lesson/marketing/announcement management and partner consumption; tests and viewport evidence in `STATUS.md`                                                               |
| A13       | [x] Partner tools, team, network and profile workflows; see `STATUS.md`                                                                                                               |
| A14       | [x] Public pages, calculator, token status, legal placeholders, and partner/admin authentication; see `STATUS.md`                                                                     |
| B1        | [x] code; owner accepted Gate A; commit `15a6987`; staging deferred                                                                                                                   |
| B2        | [x] implemented subset; commits `a6c7a35`, `f1aff40`; deferred items above                                                                                                            |
| B3        | [ ] M3-01–M3-06 local checks recorded; M3-03–M3-06 scope proposals pending owner confirmation; activation idempotency and full purchase flow remain; B3 remains open; see `STATUS.md` |
| B4–B10    | [ ] Not started                                                                                                                                                                       |
| C1–C5     | [ ] Not started                                                                                                                                                                       |

## Archive: old IDs to new numbering

| Old task | New task/status                                                                                                                  |
| -------- | -------------------------------------------------------------------------------------------------------------------------------- |
| M0-01    | done (`433e3f3`)                                                                                                                 |
| M0-02    | done (`433e3f3`)                                                                                                                 |
| M0-03    | done (`433e3f3`)                                                                                                                 |
| M0-04    | done (`433e3f3`)                                                                                                                 |
| M0-05    | done (`433e3f3`)                                                                                                                 |
| M0-06    | done (`433e3f3`)                                                                                                                 |
| M0-07    | done (`433e3f3`)                                                                                                                 |
| M0-08    | done (`433e3f3`)                                                                                                                 |
| M1-01    | B1; code present, Gate A owner-accepted; staging deferred                                                                        |
| M1-02    | B1; code present, Gate A owner-accepted; staging deferred                                                                        |
| M1-03    | B1; code present, Gate A owner-accepted; staging deferred                                                                        |
| M1-04    | B1; code present, Gate A owner-accepted; staging deferred                                                                        |
| M1-05    | B1; code present, Gate A owner-accepted; staging deferred                                                                        |
| M1-06    | B1; code present, Gate A owner-accepted; staging deferred                                                                        |
| M1-07    | B1; code present, Gate A owner-accepted; staging deferred                                                                        |
| M1-08    | B1; code present, Gate A owner-accepted; staging deferred                                                                        |
| M1-09    | B1; code present, Gate A owner-accepted; staging deferred                                                                        |
| M1-10    | B1; code present, Gate A owner-accepted; staging deferred                                                                        |
| M2-01    | B2; implemented subset (`a6c7a35`, `f1aff40`), deferred items remain                                                             |
| M2-02    | B2; implemented subset (`a6c7a35`, `f1aff40`), deferred items remain                                                             |
| M2-03    | B2; implemented subset (`a6c7a35`, `f1aff40`), deferred items remain                                                             |
| M2-04    | B2; implemented subset (`a6c7a35`, `f1aff40`), deferred items remain                                                             |
| M2-05    | B2; implemented subset (`a6c7a35`, `f1aff40`), deferred items remain                                                             |
| M2-06    | B2; implemented subset (`a6c7a35`, `f1aff40`), deferred items remain                                                             |
| M2-07    | B2; implemented subset (`a6c7a35`, `f1aff40`), deferred items remain                                                             |
| M2-08    | B2; implemented subset (`a6c7a35`, `f1aff40`), deferred items remain                                                             |
| M2-09    | B2; implemented subset (`a6c7a35`, `f1aff40`), deferred items remain                                                             |
| M3-01    | B3; implementation `fa8ef0b`, local Mongo acceptance passed 2026-11-27                                                           |
| M3-02    | B3; off-platform plan-invoice payment/status slice; local acceptance `M3-02: add atomic plan invoice payment recording`          |
| M3-03    | B3; agent-proposed plan invoice issue/void lifecycle; local Mongo acceptance; commit `M3-03: add plan invoice lifecycle`         |
| M3-04    | B3; agent-proposed invoice status summary; focused local Mongo acceptance passed 2026-11-27; scope pending owner confirmation    |
| M3-05    | B3; agent-proposed supported manual-payment method allowlist; local checks recorded 2026-11-27; scope pending owner confirmation |
| M3-06    | B3; not started                                                                                                                  |
| M3-07    | B3; not started                                                                                                                  |
| M3-08    | B3; not started                                                                                                                  |
| M4-01    | B4; not started                                                                                                                  |
| M4-02    | B4; not started                                                                                                                  |
| M4-03    | B4; not started                                                                                                                  |
| M4-04    | B4; not started                                                                                                                  |
| M4-05    | B4; not started                                                                                                                  |
| M4-06    | B4; not started                                                                                                                  |
| M4-07    | B4; not started                                                                                                                  |
| M4-08    | B4; not started                                                                                                                  |
| M4-09    | B4; not started                                                                                                                  |
| M5-01    | B5                                                                                                                               |
| M5-02    | B5                                                                                                                               |
| M5-03    | B5                                                                                                                               |
| M5-04    | B5                                                                                                                               |
| M5-05    | B6                                                                                                                               |
| M5-06    | B6                                                                                                                               |
| M5-07    | B6                                                                                                                               |
| M5-08    | B6                                                                                                                               |
| M5-09    | B6                                                                                                                               |
| M5-10    | B6                                                                                                                               |
| M5-11    | B6                                                                                                                               |
| M5-12    | B6                                                                                                                               |
| M5-13    | B6                                                                                                                               |
| M6-01    | B5; not started                                                                                                                  |
| M6-02    | B5; not started                                                                                                                  |
| M6-03    | B5; not started                                                                                                                  |
| M6-04    | B5; not started                                                                                                                  |
| M6-05    | B5; not started                                                                                                                  |
| M6-06    | B5; not started                                                                                                                  |
| M6-07    | B5; not started                                                                                                                  |
| M6-08    | B5; not started                                                                                                                  |
| M7-01    | B7; not started                                                                                                                  |
| M7-02    | B7; not started                                                                                                                  |
| M7-03    | B7; not started                                                                                                                  |
| M7-04    | B7; not started                                                                                                                  |
| M7-05    | B7; not started                                                                                                                  |
| M7-06    | B7; not started                                                                                                                  |
| M7-07    | B7; not started                                                                                                                  |
| M7-08    | B7; not started                                                                                                                  |
| M8-01    | B8; not started                                                                                                                  |
| M8-02    | B8; not started                                                                                                                  |
| M8-03    | B8; not started                                                                                                                  |
| M8-04    | B8; not started                                                                                                                  |
| M8-05    | B8; not started                                                                                                                  |
| M8-06    | B8; not started                                                                                                                  |
| M8-07    | B8; not started                                                                                                                  |
| M8-08    | B8; not started                                                                                                                  |
| M8-09    | B8; not started                                                                                                                  |
| M9-01    | B9; not started                                                                                                                  |
| M9-02    | B9; not started                                                                                                                  |
| M9-03    | B9; not started                                                                                                                  |
| M9-04    | B9; not started                                                                                                                  |
| M9-05    | B9; not started                                                                                                                  |
| M9-06    | B9; not started                                                                                                                  |
| M10-01   | B10                                                                                                                              |
| M10-02   | B10                                                                                                                              |
| M10-03   | B10                                                                                                                              |
| M10-04   | B10                                                                                                                              |
| M10-05   | B10                                                                                                                              |
| M10-06   | C1-C5                                                                                                                            |
| M10-07   | C1-C5                                                                                                                            |
| M10-08   | C1-C5                                                                                                                            |
| M10-09   | C1-C5                                                                                                                            |
| M10-10   | C1-C5                                                                                                                            |
| M10-11   | C1-C5                                                                                                                            |
| M10-12   | C1-C5                                                                                                                            |
| D-01     | done (`9a1a91f`)                                                                                                                 |
| D-02     | A7/A12/A13 frontend demo code (`840a29c`); acceptance pending                                                                    |
| R-01     | done (`ef7022e`)                                                                                                                 |
| R-02     | done (`dc54ad0`)                                                                                                                 |
| S-01     | done (`4daefe7`)                                                                                                                 |
| F-01     | done (`10d3926`)                                                                                                                 |
