# Open questions for the owner

11. **Screenshot tracking:** Should generated demo screenshots under `docs/screenshots/` stay tracked in Git, or should they be ignored and regenerated locally/on demand?

1. **GST rounding convention — decided 2026-11-24.** Round half-up per line to the nearest paise. For intra-state tax, allocate any odd paise to SGST.

1. **Confirm account lockout defaults.** Implemented defaults: lock after 5 failed login attempts for 15 minutes. Both are environment-configurable.

1. **Confirm session duration defaults.** Implemented defaults: 4 hours for administrators and 12 hours for partners. Both are environment-configurable.

1. **Production MongoDB authorization.** Atlas roles are provisioned out of band. Migrations only verify required roles and prepare collections/indexes. Local MongoDB mirrors the `crm`/`crm_immutable` database split; staging authorization probes remain deferred until release preparation.

1. **M1 security threshold review.** Login and password-reset IP/account limits now use Redis expiring counters, in addition to account lockout. Review the configurable defaults against production traffic and the trusted one-hop proxy before staging.

The stack is settled in `docs/DECISIONS.md`: Next.js, NestJS, MongoDB/Mongoose, Redis for sessions and queues only, and RustFS for local S3-compatible object storage. The S3 endpoint can be replaced with another provider. The roadmap's full text is preserved in `docs/SPEC.md` and `docs/ARCHITECTURE.md`; where source extracts conflict with the recorded project decision, the project decision governs implementation.

6. **D-01 implementation audit.** R-02 moved live accesses to partner-scoped `partners`, `partner_users`, and `kyc_documents` collections into `PartnersRepository`; the static test rejects model imports outside repositories/model definitions. Application and territory intake remains in its public/admin application workflow. The web uses Next.js App Router, React and shared Zod contracts; Tailwind CSS, shadcn/ui, React Hook Form and TanStack Query are not installed. `VITE_API_MODE` remains an inherited environment variable name in the Next.js app and should be renamed in a separate code task.

7. **Invoice PDF generation.** The partner demo invoice builder prints from the browser and does not generate a PDF. Use pdfmake when the real invoice API is implemented; confirm PDF layout and storage during that API task.

8. **Lead-page mock throttle default.** The demo limits accepted public capture submissions to three per IP and three per page slug in 60 seconds. Confirm the production API thresholds, expiry behavior, and trusted-proxy IP source when the real M7 endpoint is built.

9. **R-01 roadmap/code reconciliation.** M2 implementation code exists without per-task checkboxes in `docs/PROGRESS.md`: `apps/api/src/modules/partners/` covers territories, applications, partner provisioning/hierarchy, admin partner status, and partner network; `apps/api/src/modules/files/` covers private KYC upload/retrieval; `apps/api/src/modules/identity/` provides user/role/session/permission/audit behavior; M2 tests live primarily in `apps/api/test/health.integration.test.ts`. M2-05 seat-limited invites and the M2-07 partner 2FA reset remain deferred. Frontend demo screens for orders, invoices, wallets, customers, leads, tickets, and learning are mock-only work and do not satisfy backend roadmap tasks M3+ or M7/M9/M10. The R-02 runtime model-access inventory and its remaining non-partner-owned public intake boundary are recorded in `docs/PROGRESS.md`. M0-01 has no dedicated automated test named in progress evidence; M0-05 has an applied-migration record but no migration test named. Other M0/M1 ticked tasks have the test or CI evidence cited in the R-01 table; M2 items are not ticked.

10. **M3-01 billing defaults.** Where DATA_MODEL 8.3 does not specify formatting or timezone, invoice numbers use `YYYY-YY/000001` and financial-year boundaries use India Standard Time (UTC+05:30), consistent with the GST/Indian billing context. Payments duplicate `partnerId` from their invoice so the required repository scope can be applied directly. Payment method values remain free-form strings until M3-05 defines the supported methods.

11. **Plan price bands and ID quotas.** SPEC §4 says plans have tier price bands and ID quotas but does not specify production values or whether quotas are one-time, annual, or tied to a partner's downline. A5 uses clearly labelled illustrative demo values only. Owner must decide actual ranges and quota meaning before plans are switched to the API or used for onboarding/payment.

12. **Service form field lifecycle.** The service/form SPEC lists configurable per-service fields but does not define field types or whether edits need draft, publish, retire, or compatibility states. A6 uses common text, textarea, number, email, phone, date, select, and checkbox fields; saves append a version in demo data. Confirm the production field types and version/publish lifecycle before the B5 service/form API is enabled.

13. **A8 payout threshold.** The commission demo seeds an editable minimum withdrawal of ₹50 (5,000 paise) as an illustrative value. Finance must confirm the production minimum before the B8 payout API is enabled. Commission TDS remains off until the owner's accountant chooses a percentage and threshold, as called out in SPEC §5.4.

14. **A9 support defaults.** The ticket demo starts partner-submitted cases at normal priority; partner and support replies are kept in the conversation and do not change status automatically, so support staff choose status explicitly. The SPEC does not define response-time targets, SLA clocks, or notification timing; confirm these before B9 support APIs are enabled.

15. **A10 report scope.** SPEC §5.5 calls for standard reports with CSV export but does not name report types, date filters, or revenue recognition rules. The demo provides all-time order counts and gross recorded order totals by status plus partner order activity; gross order value is not recognized company revenue. Confirm production report definitions, date/timezone filters, and accounting treatment before B9 reporting APIs are enabled.

16. **A11 settings defaults.** The demo seeds an invoice pattern of `{PREFIX}/{FY}/{SEQ}`, email templates with `{{businessName}}`, `{{orderNumber}}`, and `{{status}}` placeholders, and support targets of 24 hours for first response and 72 hours for resolution. Settings changes stay in local mock data; emails are not sent and SLA timers are not run. Confirm invoice-number formatting, email content/placeholders, business-hours and holiday handling, and SLA targets before these settings control live workflows. Mock user creation does not store the submitted password or create a real login; confirm the production invitation/password bootstrap flow in the identity API task.

17. **A12 content workflow.** The SPEC names learning lessons, marketing downloads, and announcements but does not define content fields, approval stages, or media formats. The demo supports draft/published/archived text records, immediate publish, and downloadable `.txt` marketing copy; seeded quiz questions remain fixed. Confirm whether production content needs reviewer approval, uploaded media, or a versioned lesson/quiz lifecycle before the B9 content API is enabled.

18. **A13 network and partner profile demo defaults.** The network performance cards aggregate order count, completed order count, and gross recorded order value for the actor's own partner plus the authorized downline, across all seeded order history; they are not date-filtered or accounting revenue. Confirm production reporting period and performance measures before the partner-network API is enabled. The mock profile keeps only the last four digits of a submitted bank account, and its 2FA switch is a display preference rather than authenticator enrollment; real bank/KYC processing and TOTP enrollment must use the authorized backend flows before release.
