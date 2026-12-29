# Decisions

## 2026-12-30 — owner decisions for deferred B7/B2 and C2/C3 work

- **Decision:** B7 customer CSV import/export will use the existing customer
  fields, partner-scoped repositories, a maximum of 5,000 rows, per-row error
  reporting, duplicate-phone rows skipped and reported, spreadsheet-formula
  injection blocking, and audit records for both import and export.
- **Difference from existing docs:** `docs/QUESTIONS.md` and the CRM README
  explicitly deferred CSV import/export; `ROADMAP.md` only states the broader
  5,000-row import acceptance. This decision supplies the missing bounded CSV
  behavior without changing existing customer fields.
- **Decision:** B2 partner seats default to five active users plus pending
  invites, with an administrator-controlled per-partner limit.
- **Difference from existing docs:** `ROADMAP.md` and QUESTIONS item 9 only say
  seat-limited invites remain deferred; they define no default or counting rule.
- **Decision:** KYC expiry reminders are sent 30 days and 7 days before expiry
  and on expiry through in-app notifications and the email outbox, with
  idempotent/no-duplicate delivery and no automatic suspension.
- **Difference from existing docs:** `SPEC.md` defines KYC review and manual
  suspension but no expiry schedule or reminder delivery policy.
- **Decision:** Partner 2FA reset is admin-only, requires a reason, revokes
  sessions, audits the action, notifies the partner, and forces new setup at the
  next login.
- **Difference from existing docs:** `SPEC.md` names admin reset-2FA and
  mandatory TOTP, while `ROADMAP.md` marks the backend reset as deferred; this
  decision supplies the reset semantics.
- **Decision:** C2's local dev-only load target is p95 under two seconds for
  main pages and APIs with 50,000 orders and 20 concurrent users.
- **Difference from existing docs:** `ROADMAP.md` requires performance/load
  evidence but names no p95/concurrency target; this decision defines it.
- **Decision:** C3 runs a daily encrypted Mongo and file-storage backup, keeps
  14 days, and performs a restore drill on test data. Off-server storage and
  server scheduling remain owner actions.
- **Difference from existing docs:** `MILESTONES.md` requires nightly encrypted
  database and storage backups plus a restore drill but does not specify a
  retention period or scheduling ownership; this decision sets daily/14-day
  local behavior and keeps deployment concerns external.

## 2026-11-30 — delegated engineering review for B4

The owner delegated line-by-line engineering reviews, including M4-06 ledger review and Gate B review, to Codex for this run and future runs. Reviews must be labeled `Agent self-review under owner delegation`; no human review or approval may be claimed. The reviewer records specific findings and fixes, and Gate B is only recorded accepted after all B4 acceptance evidence and reviews are complete. Money, credentials, real payments, real outbound messages, and unresolved business/legal decisions remain out of scope.

## 2026-11-26 — generated frontend screenshots

- **Decision:** Do not track `docs/screenshots/`; keep generated local screenshots and rely on Playwright to regenerate them.
- **Reason:** They change between runs and create noisy diffs. Add curated evidence elsewhere only when explicitly needed.

## 2026-11-26 — generated Next.js environment declaration

- **Decision:** Ignore `apps/web/next-env.d.ts` as generated Next.js output.
- **Reason:** Next.js rewrites this file during builds; it should not create unrelated source diffs.

Record implementation decisions and dependencies with date and reason.

## 2026-12-12 — M6-01 catalogue YAML parser

- **Decision:** Use the small `yaml` package to parse `ops/catalogue/*.yaml` before shared Zod validation; keep the importer idempotent and transactional through the existing Mongoose repositories.
- **Reason:** YAML is the owner-defined M6-01 input format. The dependency avoids inventing a parser, adds no payment or network behavior, and is limited to the catalogue import command.

## 2026-12-14 — M6-02 synthetic GST review defaults

- **Decision:** Synthetic GST-registration imports remain inactive, carry
  `needsReview: true`, and create unpublished form versions until owner-approved
  service terms (OA-03) exist. The fixture stays under API test fixtures and is
  never part of `ops/catalogue/` releases.
- **Reason:** This is the owner's bounded engineering-verification slice; the
  fail-closed defaults prevent synthetic values from becoming orderable or
  production configuration.

## 2026-11-24 — monorepo tooling

- **Decision:** pnpm 12.11.2 workspaces, Turborepo, strict TypeScript defaults, ESLint, Prettier, and Husky/lint-staged hooks.
- **Reason:** M0-01 explicitly requires this repository baseline.

## 2026-11-24 — application stack and primary database

- **Decision:** Next.js web app and NestJS API, with MongoDB as the primary database, Mongoose for models, and migrate-mongo for migrations. Redis is reserved for sessions and queues; it is not a system-of-record database. The local object-storage container is RustFS; the S3 endpoint and credentials remain configurable so a hosted S3-compatible service can replace it.
- **Reason:** The roadmap's fixed web/API choices and MongoDB/Mongoose architecture match the implementation and the owner's database decision. Use a MongoDB replica set because money operations require transactions. Mongoose 9 is selected for connections and models; migrate-mongo manages forward-only migrations.

## 2026-11-25 — D-01 stack reconciliation

- **Decision:** API = NestJS; docs reconciled to the repo. Reason: already built and tested; roadmap D8 already specified NestJS.
- **UI library audit:** Next.js App Router, React, TypeScript and shared Zod contracts are installed. Tailwind CSS, shadcn/ui, React Hook Form and TanStack Query are not installed; see `docs/QUESTIONS.md`. Do not add them as part of D-01.

## 2026-11-26 — M3-01 invoice numbering defaults

- **Decision:** Use India Standard Time for April-to-March financial-year boundaries and format sequence numbers as `YYYY-YY/000001`. Keep invoice lines embedded; duplicate `partnerId` onto payments for repository hierarchy scope.
- **Reason:** The roadmap specifies the financial-year boundary and integer paise, while the database model leaves format/timezone unspecified. These defaults align with the Indian GST context and the repository-scope requirement; payment methods remain open until M3-05.

## 2026-11-24 — dependency build policy

- **Decision:** Allow the `esbuild` package install script; keep other dependency build scripts denied unless separately reviewed.
- **Reason:** pnpm 12 blocks dependency lifecycle scripts by default. `esbuild` was the only ignored build script during the initial install and is used by the TypeScript/build toolchain.

## 2026-11-24 — local S3-compatible object storage

- **Decision:** Use the official RustFS 1.0.5 container for local S3-compatible storage instead of MinIO.
- **Reason:** The documented `minio/minio` Docker Hub image is no longer pullable, and the upstream project is archived. RustFS publishes a pullable container with S3 API and health endpoints. The application continues to use the roadmap's S3-compatible storage interface through environment variables.

## 2026-11-25 — private KYC object storage client

- **Decision:** Use AWS SDK for JavaScript v3 S3 client for KYC object storage operations.
- **Reason:** It supports the local RustFS S3-compatible endpoint and hosted S3-compatible storage using standard commands, without generating public or presigned download URLs. Document retrieval remains authenticated and streamed through the API.

## 2026-11-24 — M0 test tooling

- **Decision:** Use Node's built-in test/assert APIs through `tsx` for TypeScript tests, Supertest for API HTTP integration checks, and Playwright Test for browser smoke checks. API integration tests create and drop a uniquely named database only when `MONGODB_TEST_URI` explicitly identifies a test database.
- **Reason:** This covers the roadmap's M0 shared-helper tests, API harness, data factory entry point, Playwright configuration, and Compose smoke workflow without adding a separate unit-test framework or introducing another database service.

## 2026-11-24 — M1 identity and access

- **Decision:** Use `@node-rs/argon2` with Argon2id, `ioredis` for opaque server-side sessions, `otplib` for TOTP, and Nodemailer for email delivery. Keep password-reset tokens hashed in MongoDB and put outbound messages in a MongoDB outbox polled by the worker with bounded exponential retries. Use separate admin/partner session cookies plus a session-bound CSRF token.
- **Reason:** This implements the roadmap's M1 security behavior while keeping MongoDB as the primary and audit data store. The Rust-backed Argon2 binding avoids unreviewed native install scripts in the container dependency stage. Redis stores only expiring session state.
- **Defaults pending owner review:** 5 failed logins / 15-minute lockout; admin 4-hour sessions; partner 12-hour sessions. Production rejects the development bootstrap password and requires a 64-hex field-encryption key and a non-development session secret.

## 2026-11-24 — immutable MongoDB database and owner gates

- **Decision:** `crm` stores mutable application data. `crm_immutable` stores `audit_log`, `ledger_entries`, and `order_events`. MongoDB Atlas users authenticate against `admin`; `crmApplication` has read/write on `crm` and only find/insert on `crm_immutable`. `crmMigrator` is a separate migration identity. API/worker use `MONGODB_URI`; migration jobs alone use `MONGODB_MIGRATE_URI`. Database migrations verify these externally provisioned roles and never create/update them.
- **Reason:** the owner explicitly approved this split and least-privilege shape. Redis remains limited to sessions and queues. Local Compose uses equivalent Mongo roles and preserves the prior `franchise_crm` database as a copy source; staging skips that local-only copy.
- **Owner decisions:** M1 is accepted on local checks; live staging authorization/demo is deferred until release preparation. GST rounds half-up per line; an odd intra-state paisa is assigned to SGST. Before M10, run Atlas principal/probe/demo checks and confirm the Atlas IP allowlist.

## 2026-11-30 — delegated B4 ledger reviews and continuation

- **Decision:** Under the owner's standing delegation in the current task prompt, the agent performs and records line-by-line ledger reviews and may accept Gate B only after all B4 acceptance evidence is complete. Review attribution must say “Agent review under owner delegation”; it must never claim human review. M4-11 covers append-only wallet adjustment requests and maker-checker decisions; M4-12 covers read-only reconciliation with durable alert records and no automatic repair. Scope proposals in `docs/QUESTIONS.md` items 41 and 42 are accepted under that delegation.
- **Reason:** The owner explicitly delegated engineering, review, and gate decisions while preserving safety limits: synthetic data only, no external payment/messages/credentials, no invented business limits, no destructive volume commands, and no push/merge to `main`.
- **Gate B result:** M4-12 read-only reconciliation, its hostile second review, and the local B4 acceptance checks are complete. Gate B is accepted by agent review under owner delegation dated 2026-11-30; this is not a human owner review. Mongo remains primary and Redis remains limited to sessions/queues.

## 2026-11-30 — default-closed plan-ID entitlement policy

- **Decision:** Track each approved plan purchase and its payment state in a MongoDB entitlement record, but do not issue IDs based on the current `idQuota` field. Preserve the quota value as a snapshot and require an owner-approved allocation policy/configuration before any issuance.
- **Reason:** `docs/QUESTIONS.md` item 11 leaves quota meaning and cadence undefined. Treating zero, null, or a positive number as an allocation instruction would invent a business rule. `awaiting_payment` transitions to `policy_required` after successful payment, with partner-scoped status visibility only.
- **UI clarification (2026-12-01):** Public plan cards call `idQuota` a configured snapshot and state that allocation is pending and no IDs are issued; the partner status uses the same explicit default-closed explanation. This does not set quota values, meaning, or cadence.

## 2026-12-01 — B5 closure and M5-05 default-closed pricing/order boundary

- **Decision:** Close B5 under the owner's delegation as complete-but-gated. Service prices and tax metadata must be stored per service/revision as configuration, with `pricingApproved: false` by default, integer-paise amount, configured rate, opaque tax-treatment code, effective-from date, and approver/time on approval. A settings manager explicitly approves pricing; a separately saved form version also requires settings-manager approval before partner orderability. Public and partner catalogue reads expose only active services with currently effective approved pricing and the exact approved form version.
- **M5-05 boundary:** Implement only partner draft-order persistence. It snapshots service and approved form/answers, records an append-only order event transactionally, and keeps `totalPaise: null`. It does not calculate tax, create customer records, reserve wallet funds, charge, issue an invoice, or process payment. The authenticated partner is the order owner; repository reads use `scopeToActor`. An idempotency key is unique within that partner scope.
- **Reason:** This completes the documented B5 engineering acceptance without inventing production values and provides the smallest first B6 persistence slice. Explicit admin approval keeps real priced ordering off until configured, while Mongo transactions preserve order/event consistency. Global catalogue configuration is not partner-owned; order records are.
- **Assumptions and limits:** Price, tax rate/code and effective date are configuration inputs, not embedded business-policy defaults. Tax metadata is opaque; no tax calculation or legal interpretation is implied. Synthetic test/demo inputs are not production values. No new package was required. This is an agent decision under owner delegation, not human approval.
