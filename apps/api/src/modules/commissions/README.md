# Commissions module

## Purpose

Commission rules, entries, statements, and payouts.

## Public functions

Defined by the module service and controller APIs documented in `docs/API.md`.

## Invariants

Commission derives from configured rules; refunds reverse earned amounts; payouts cannot exceed funds.

M5-19 registers `CommissionEngineService` through `ORDER_COMPLETION_COMMISSION`. It resolves active rules at the order's persisted `approvedAt` using service+partner, service+tier, service, partner, then global precedence; ties use newest `effectiveFrom` and lowest id. Rates are integer basis points with floor arithmetic over the persisted GST-exclusive paise snapshot. A unique immutable order/type entry and `order-commission:<orderId>` key make credits replay-safe inside the caller's Mongo transaction. Migration `202612050029-commission-completion.js` adds the rule and immutable-entry indexes. No matching rule yields zero commission and does not block completion.

## Tests that protect this module

Rule precedence and integer calculation are covered by unit tests; the focused real-Mongo HTTP workflow verifies one persisted commission credit and ledger entry under concurrent completion retries, rollback, and partner/processor authorization. Wallet reconciliation now has focused real-Mongo evidence for synthetic mismatch alerts, repeat-run deduplication, and no automatic repair. Reversals and payout limits remain out of scope.
