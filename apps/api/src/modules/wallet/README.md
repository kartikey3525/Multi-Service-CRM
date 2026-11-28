# Wallet module

## Purpose

Partner wallets, top-ups, and append-only ledger.

## Public functions

`GET /api/v1/partner/wallet` returns the authenticated partner's own wallet as
`{ wallet }`. It requires a partner session with `wallet.read`; the controller
does not accept a partner ID, and `WalletService` derives the ID from the
authenticated actor. The service returns 404 when first-payment wallet
provisioning has not created a wallet yet; reads never create or initialize
wallets.

`WalletRepository.findForActor` reads a partner wallet only after `wallet.read`
and always applies `scopeToActor` to `partnerId`. The named
`ensureForActivatedPartner` provisioning bypass is restricted to an admin with
`payments.record`; it applies the actor scope and is used only inside the first
plan-payment activation transaction.

`POST /api/v1/partner/wallet/topups` accepts `amountPaise`, `paymentDate`,
`reference`, and one genuine PDF/JPEG/PNG proof file. It requires
`wallet.topup_request`, an active partner session, and an initialized wallet.
`GET /api/v1/partner/wallet/topups` requires `wallet.read` and returns at most
100 of the actor's own request records. Both routes use `WalletRepository`;
history and submission responses omit the private proof object key.

`GET /api/v1/admin/wallet/topups` is a read-only, pending-only finance queue.
It requires an admin actor with `wallet.topup_approve`, returns oldest requests
first, and accepts bounded `page`/`pageSize` query values (1–50 items per page).
Queue metadata never includes storage keys or public URLs.
`GET /api/v1/admin/wallet/topups/:id/proof` uses the same permission and streams
the original private proof through the API with `private, no-store` and
`nosniff` headers. Every successful proof read adds an immutable
`wallet.topup_proof_viewed` audit event. Both operations query `TopupModel`
only through `WalletRepository`; the named finance permission defines the
intentional network-wide admin view, while partner actors are denied.
`POST /api/v1/admin/wallet/topups/:id/reject` rejects one pending request with
a required single-line reason. The pending-to-rejected update, audit event, and
plain-text rejection notice in the global email outbox commit in one Mongo
transaction. Rejected requests are terminal; the endpoint cannot approve a
request, and rejection never changes wallet balances or ledger entries.

## Invariants

Wallets are unique per partner. `balancePaise` and `heldPaise` are
non-negative safe integer paise, with INR as the only currency. Initial wallet
provisioning creates a zero-balance, zero-hold record and an audit entry in the
same transaction as first partner activation. It does not create a ledger
entry or move funds. Failed activation/payment transactions leave no wallet.
The partner read endpoint returns only the actor's wallet and ignores
caller-supplied partner IDs. A missing wallet produces 404 without mutation.

All balance changes go through LedgerService; ledger entries are immutable;
idempotency keys are unique. The M4-01 slice does not yet implement ledger
movement or top-up posting. M4-03 records a pending request and immutable audit
event but does not change wallet balances. Proofs are written to the existing
private object bucket without a public URL; failed Mongo persistence removes
the uploaded object. M4-04 provides read-only finance queue/proof views. M4-05
adds reasoned rejection and a queued partner notice, but does not post funds.
Top-up approval remains unimplemented. The proposed M4-06 approval transaction
is recorded in `docs/QUESTIONS.md` item 36 and is blocked until its ledger
changes receive owner line-by-line review. Debit/credit APIs, reconciliation,
and adjustment remain later B4 work.

## Tests that protect this module

`wallet.repository.test.ts` checks repository permission gates. The repository-
scope test includes `WalletModel`. `wallet-migration.test.ts` checks integer-paise
validation and the unique partner index. `payment-recording.integration.test.ts`
verifies first activation creates exactly one audited zero wallet and a failed
activation rolls it back. `wallet.integration.test.ts` checks the authenticated
read endpoint, `wallet.read` denial, caller-supplied partner-ID isolation, and
404 for an active partner without a wallet against real MongoDB.
`wallet-topup-migration.test.ts` checks the top-ups validator and indexes;
`wallet-topup.integration.test.ts` checks request permissions, private proof
storage/response redaction, actor-scoped history, transactional audit, missing
wallet handling, and object cleanup when persistence fails against MongoDB and
the local object store. It also verifies the finance queue's pagination and
metadata, role denial, authenticated private proof streaming, response headers,
per-view audit writes, and unchanged top-up/wallet state against real MongoDB
and the local object store. The integration also checks rejection permission,
required-reason validation, concurrent single-transition behavior, atomic
status/audit/outbox rollback, queued notice, and unchanged wallet balance. The
rejection migration test verifies reversible validator extension without
resetting existing constraints.
Concurrency, ledger immutability, top-up posting, holds, and reconciliation
remain later B4 acceptance work.
