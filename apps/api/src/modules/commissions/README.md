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

## M8-01 commission/payout data foundation

The bounded foundation adds validated payout requests, payout batches, and
unique batch-membership records with integer-paise fields. `CommissionFoundationRepository`
exposes actor-scoped commission, payout-request, and batch-entry reads; no
endpoints, rule resolution, payout processing, or ledger posting are included.
Migration `202612170040-commission-payout-foundation.js` is idempotent.

## M8-03 rule resolution

`commission-resolution.ts` is a pure resolver for active candidates at an
explicit evaluation date. It applies specificity, priority, newest-creation,
and stable-ID tie breaks without database, clock, HTTP, ledger, or entry side
effects. Percentage calculations use shared integer basis-point half-up
rounding; M8-04 engine integration is not included.

## M8-04 completion engine

The completion provider now applies the resolver to the completing partner and
persisted upline ancestors inside the caller's transaction. Matching active
wallets receive one integer-paise commission entry and ledger credit per
`(orderId, partnerId, type)` key; no matching rule or wallet produces no upline
credit. Migration `202612180041-commission-upline-unique.js` replaces the old
order-only unique index so upline credits can coexist. Refund reversal and
payout processing remain out of scope.

## M8-05 partner commission reads

`CommissionPartnerController` exposes read-only own and permitted-downline
views. Repositories apply `scopeToActor`, cap pages at 100, sort by creation
date plus stable ID, and accept date bounds. Responses use redacted references,
integer-paise amounts, level, status, and date; downline rows add only partner
code and business name. No payout, statement, calculation, ledger, or write
operation is performed.

## M8-06 partner payout requests

`PayoutPartnerController` exposes actor-scoped pending payout creation and
pagination. Creation is fail-closed until an approved minimum setting exists,
requires an active partner with bank/PAN presence and fresh 2FA, validates
integer paise against available commission credits, and uses a partner
idempotency key. The request, audit record, and existing email outbox notice
share one Mongo transaction; wallet balances and ledger entries are unchanged.
Responses redact bank/PAN and internal identifiers. Batch building, TDS,
settlement, payout ledger entries, and M8-07 remain out of scope.

## M8-07 admin payout batches

`PayoutAdminController` is restricted to `payouts.manage`. Finance admins can
select pending requests once, compute approved-settings TDS with integer
half-up paise math, export a redacted CSV, and mark a batch paid with a required
bank reference. Payment debits each partner wallet and appends one immutable
`payout` ledger entry per request in the same transaction, with idempotent
replay and an existing outbox notice. No bank gateway, refund, TDS policy
defaults; M8-08 settings administration is a separate bounded slice below.

## M8-08 payout settings

`PayoutSettingsController` exposes settings-permission GET/PUT endpoints for the
minimum payout, TDS basis points, threshold, and explicit approval flag. Values
are validated as integer paise/basis points, changes are audited with before and
after values, and missing settings are fail-closed with illustrative defaults
only. The accountant note in the admin settings screen makes clear that these
values are not production tax advice. Existing payout requests and batches read
the settings through the existing repository boundary; no wallet or ledger
behavior is changed.

## TDS integer guard regression

`computePayoutTax` rejects a safe input whose basis-point multiplication would
exceed the safe integer range before rounding. Valid integer-paise results and
half-up rounding are unchanged; the focused M8 rules suite covers this guard.

## M8-09 annual commission summary

`GET /v1/partner/commissions/annual.csv?year=YYYY` is a read-only,
`commissions.read`-guarded export for the authenticated partner's April–March
financial year. It uses `scopeToActor`, emits integer-paise credit/reversal/net
totals without order-level PII, and records an export audit event. Downline data,
refund behavior, commission schema changes, payouts, wallet and ledger writes
remain out of scope.
