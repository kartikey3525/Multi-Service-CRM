# Wallet module

## Purpose

Partner wallets, top-ups, and append-only ledger.

## Public functions

Defined by the module service and controller APIs documented in `docs/API.md`.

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

All balance changes go through LedgerService; ledger entries are immutable;
idempotency keys are unique. The M4-01 slice does not yet implement ledger
movement, top-up posting, debit/credit APIs, reconciliation, or adjustment.

## Tests that protect this module

`wallet.repository.test.ts` checks permission gates. The repository-scope test
includes `WalletModel`. `wallet-migration.test.ts` checks integer-paise
validation and the unique partner index. `payment-recording.integration.test.ts`
verifies first activation creates exactly one audited zero wallet, a failed
activation rolls it back, and partner reads cannot escape the actor subtree.
Concurrency, ledger immutability, top-up posting, holds, and reconciliation
remain later B4 acceptance work.
