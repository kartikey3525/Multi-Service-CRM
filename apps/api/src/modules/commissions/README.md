# Commissions module

## Purpose

Commission rules, entries, statements, and payouts.

## Public functions

Defined by the module service and controller APIs documented in `docs/API.md`.

## Invariants

Commission derives from configured rules; refunds reverse earned amounts; payouts cannot exceed funds.

M5-19 has a transaction-scoped integration point in Orders. No runtime matcher or credit provider is registered. A reviewed provider must resolve configured rules against the immutable snapshot and post the order-linked credit once in the caller’s Mongo session.

## Tests that protect this module

Rule precedence, exactly-once credits/reversals, and payout limits.
