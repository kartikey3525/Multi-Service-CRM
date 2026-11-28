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
movement, top-up posting, debit/credit APIs, reconciliation, or adjustment.

## Tests that protect this module

`wallet.repository.test.ts` checks repository permission gates. The repository-
scope test includes `WalletModel`. `wallet-migration.test.ts` checks integer-paise
validation and the unique partner index. `payment-recording.integration.test.ts`
verifies first activation creates exactly one audited zero wallet and a failed
activation rolls it back. `wallet.integration.test.ts` checks the authenticated
read endpoint, `wallet.read` denial, caller-supplied partner-ID isolation, and
404 for an active partner without a wallet against real MongoDB.
Concurrency, ledger immutability, top-up posting, holds, and reconciliation
remain later B4 acceptance work.
