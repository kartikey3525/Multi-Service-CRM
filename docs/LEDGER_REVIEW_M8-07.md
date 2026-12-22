# M8-07 admin payout batch builder review

**Status:** Pending owner line-by-line review. This is an implementation review
prepared under the owner's authorization, not a human review and not Gate C or
Gate D acceptance.

Scope reviewed: finance-admin batch selection, integer-paise TDS calculation,
CSV export, idempotent payment, wallet debit and payout ledger posting, audit,
and existing outbox notification. M8-08 and later work are not started.

| Area                             | Finding                                                                                                                                                                                                     | Severity | Disposition                                                                                    |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------: | ---------------------------------------------------------------------------------------------- |
| Permission gating                | All batch list/create/export/pay routes declare `payouts.manage`; repository methods also enforce the admin actor.                                                                                          |     Info | Open for owner review                                                                          |
| Pending selection and membership | Batch creation accepts only pending requests, marks them in the transaction, and uses unique request membership to prevent duplicate batching under retries.                                                |   Medium | Real-Mongo concurrency evidence remains open                                                   |
| TDS and money                    | TDS uses approved integer basis points and threshold with shared half-up paise arithmetic; missing settings fail closed and no production rate is invented. Gross equals net plus TDS in persisted entries. |     High | Owner review required                                                                          |
| CSV redaction and totals         | CSV is generated from persisted gross/TDS/net values and excludes bank and PAN secrets.                                                                                                                     |   Medium | Owner review required                                                                          |
| Payment idempotency              | A trimmed bounded bank reference is required; a paid batch replays its stable result and cannot be paid twice.                                                                                              |     High | Real-Mongo replay/concurrency evidence remains open                                            |
| Wallet and ledger                | Each request conditionally debits available wallet balance and appends one idempotent `payout` ledger entry in the same session transaction.                                                                | Critical | Real-Mongo rollback and balance-bound evidence remain open; owner line-by-line review required |
| Transaction rollback             | Batch payment, wallet mutation, ledger append, request/batch state, audit and outbox are intended to commit atomically.                                                                                     | Critical | Forced-failure real-Mongo workflow not run                                                     |
| Audit and notification           | Batch lifecycle changes write audit records and use the existing email outbox boundary; no external bank gateway or notification provider was added.                                                        |   Medium | Owner review required                                                                          |
| Data scope                       | Partner-owned request reads are repository-scoped; batch administration is restricted to the finance-admin permission and responses omit sensitive banking fields.                                          |     High | Owner review required                                                                          |
| Migration                        | The forward migration adds batch membership/TDS metadata and the payout ledger reference type without editing applied migrations.                                                                           |   Medium | Migration application not run against an isolated database                                     |

## Evidence still required

The implementation has unit, lint, typecheck and build evidence, but the
following have not been run for M8-07: isolated real-Mongo batch creation
concurrency, forced rollback, payment replay and balance-bound workflow;
migration application; HTTP server checks; browser/Playwright checks; responsive
checks; and a manual accessibility audit. These are open items, not passed
criteria. The existing Compose stack and named volumes were preserved.

## Owner review request

Please review every changed model, repository, service, controller, migration,
wallet debit path and ledger append line by line. In particular confirm the
minimum payout/settings source, TDS rounding and threshold, available-balance
bound, idempotency keys and unique indexes, CSV redaction, transaction rollback,
and permission/actor scope. Record the review outcome separately before this
slice is relied on for later payout work.
