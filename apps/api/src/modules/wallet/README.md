# Wallet module

## Purpose

Partner wallets, private top-up requests, finance review, and append-only ledger posting.

## Public functions

`GET /api/v1/partner/wallet` returns the authenticated partner's wallet. It requires `wallet.read`, derives partner scope from the actor, and returns 404 without mutation if the first-payment activation transaction has not provisioned a wallet. In API mode, the partner wallet screen uses this endpoint and the existing scoped top-up history/intake endpoints; it does not call a ledger read route.

`POST /api/v1/partner/wallet/topups` accepts a positive integer-paise amount, payment date, bank reference, and genuine PDF/JPEG/PNG proof up to 10 MiB. It requires `wallet.topup_request`, an active partner and an initialized wallet. The reference key is trimmed, case-folded and reduced to ASCII letters/digits; the migration-backed unique index rejects duplicates across all requests. Proof stays in private object storage. `GET /api/v1/partner/wallet/topups` returns at most 100 actor-scoped records without proof object keys.

`GET /api/v1/admin/wallet/topups` requires an admin with `wallet.topup_approve`, returns oldest requests first, and accepts bounded pagination plus `status=pending|approved|rejected|all`. `GET /api/v1/admin/wallet/topups/:id` returns finance review details and audit history. Both are explicit network-wide finance-admin views; partner-owned records and partner details are retrieved in repositories using `scopeToActor`. `GET /api/v1/admin/wallet/topups/:id/proof` streams the private file with `private, no-store` and `nosniff` headers. Each successful view appends an immutable `wallet.topup_proof_viewed` audit event.

The admin finance queue passes the selected status, page and page size (25) to the existing paginated endpoint and uses the returned total for previous/next navigation. Empty and failed reads are shown without retaining stale rows. The status summary cards describe only the currently displayed page, not network-wide totals. Demo mode mirrors the same status filtering and pagination contract.

The admin top-up detail panel exposes a live-mode download action only when proof metadata exists. It fetches the bytes through the authenticated proof endpoint, uses a generic filename derived from the response MIME type, and revokes the temporary browser object URL. It never constructs a public storage URL or exposes the storage key; the API remains responsible for permission checks and auditing successful proof views. Demo mode shows fixture proof metadata without calling the live proof endpoint.

`POST /api/v1/admin/wallet/topups/:id/reject` requires a trimmed single-line reason and transitions only pending requests. The status change, audit record, and plain-text email outbox row commit together. `POST /api/v1/admin/wallet/topups/:id/approve` requires the same finance permission and cannot approve a request created by the same user. The pending-to-approved compare-and-set, wallet credit, immutable `crm_immutable.ledger_entries` append, audit record, and approval notice enqueue commit in one MongoDB transaction. Approval credits exactly the recorded amount in safe integer paise. Retries return the existing ledger result without another credit, audit, or notice.

## Invariants

Wallets are unique per partner. `balancePaise` and `heldPaise` are non-negative safe integer paise, with INR as the only currency. First activation provisions one zero-balance, zero-hold wallet and audit record in the existing plan-payment transaction; it does not move funds or create a ledger row.

All balance changes go through `LedgerService`. Ledger entries are append-only in `crm_immutable`; runtime reads/appends go through `LedgerRepository` and are permission-checked and actor-scoped. The `crm_app` production role requires find+insert only on ledger entries; the migrator owns schema/index creation. Redis is not used for wallet or ledger state. No payment gateway, debits, adjustments, holds, tax rules, or reconciliation UI is introduced by M4-06.

Top-up `referenceKey` migration preflights existing records for normalized collisions before backfill/index creation. A collision aborts before modifying records. `202611290017-topup-approval-ledger.js` adds the unique reference index and validated immutable ledger collection/indexes; applied migrations are not edited. The local migration was applied on 2026-11-28. Ledger review is pending: see [`docs/LEDGER_REVIEW_M4-06.md`](../../../../../docs/LEDGER_REVIEW_M4-06.md). Gate B must not be accepted until the owner reviews the ledger diff line by line.

## Tests that protect this module

`wallet.repository.test.ts` checks repository permissions; `repository-scope.test.ts` includes wallet, top-up, invoice, payment, and ledger models, rejects direct model imports, and verifies a deliberately unscoped ledger fixture is caught. `wallet-migration.test.ts` checks wallet validation and uniqueness. `wallet-topup-migration.test.ts` and `wallet-topup-approval-migration.test.ts` check validators, backfills, unique indexes, and collision preflight. `wallet.integration.test.ts` checks actor-derived reads and denial against MongoDB. `wallet-topup.integration.test.ts` checks private proof intake/reads, audit, finance scope, rejection rollback/concurrency, duplicate normalized references, approval permissions/details, concurrent approval/replay, integer-paise credit, exactly one ledger/audit/outbox record, and transaction rollback against real MongoDB and the local object store. `e2e/admin-topup-proof-live.spec.ts` checks the UI's authenticated download request, MIME-derived filename, missing-proof state, and retrieval error without approving a request.

The wallet queue browser coverage is in `e2e/admin-topup-pagination.spec.ts`; it verifies server-side filters, pagination, page reset, empty/error states, and no ledger or mutation requests. `e2e/admin-topup-proof-live.spec.ts` covers private proof download. `pnpm exec playwright test e2e/wallet-topup-review.spec.ts --workers=1` covers finance review/approval behavior. The partner wallet screen uses existing wallet/top-up APIs in live mode and clearly marks the ledger statement unavailable until ledger read access is reviewed; mock mode retains the seeded statement. `pnpm exec playwright test e2e/partner-wallet-live.spec.ts --workers=1` covers live balance/history, private proof submission, refresh, errors, and no ledger request. See [`docs/LEDGER_REVIEW_M4-06.md`](../../../../../docs/LEDGER_REVIEW_M4-06.md) for the pending owner review packet. Full Gate B review, adjustments, reconciliation, and switching admin ledger data to the live API remain outstanding.

M4-10 is blocked before implementation: the remaining B4 work requires adding ledger reads or writes, and the M4-06 line-by-line owner review and Gate B approval are still pending. The roadmap and `QUESTIONS.md` item 40 record the blocker; no M4-10 behavior is authorized or implemented.
