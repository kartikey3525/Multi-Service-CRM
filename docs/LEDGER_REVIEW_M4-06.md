# M4-06 ledger line-by-line review packet

**Review state: pending owner review. Gate B is not accepted.** This packet identifies the ledger-affecting implementation for approval of a pending wallet top-up. It is a review aid, not evidence that the owner has approved the design.

## Change under review

An authorized finance admin approves one pending top-up. In one MongoDB transaction, the application changes the request to approved, credits the partner wallet by the request's positive safe integer-paise amount, appends one immutable ledger entry, writes one audit event, and queues one plain-text notice. Concurrent retries resolve to the one existing ledger result. No gateway, partial credit, debit, adjustment, or commission behavior is included.

## Ledger code and decisions to inspect

1. [`apps/api/src/modules/wallet/ledger.service.ts`](../apps/api/src/modules/wallet/ledger.service.ts) — lines 18–58: permission and positive integer-paise checks; derives `topup-approval:<topupId>`; returns an existing idempotent credit; credits the wallet and appends a matching ledger entry with the resulting balance and actor.
2. [`apps/api/src/modules/wallet/ledger.repository.ts`](../apps/api/src/modules/wallet/ledger.repository.ts) — lines 8–50: finance-admin guard; actor-scoped queries; named admin finance bypass; append-only insert; idempotency key format.
3. [`apps/api/src/modules/wallet/wallet.repository.ts`](../apps/api/src/modules/wallet/wallet.repository.ts) — lines 121–182: reads approved request/wallet state, compare-and-set transition from pending, and safe integer balance increment. Confirm filter scope, transaction session use, and overflow rejection.
4. [`apps/api/src/modules/wallet/wallet.service.ts`](../apps/api/src/modules/wallet/wallet.service.ts) — lines 163–265: transaction boundary and order of transition, credit, audit, outbox, result; self-approval denial and replay behavior.
5. [`apps/api/src/modules/wallet/ledger.models.ts`](../apps/api/src/modules/wallet/ledger.models.ts) and [`apps/api/src/modules/wallet/models.ts`](../apps/api/src/modules/wallet/models.ts) — ledger schema/index and top-up approval fields/reference uniqueness.
6. [`apps/api/migrations/202611290017-topup-approval-ledger.js`](../apps/api/migrations/202611290017-topup-approval-ledger.js) — lines 45–72 preflight and normalized reference backfill; lines 73–136 immutable database collection validation and indexes; lines 138–156 rollback behavior. The down migration deliberately preserves ledger collection data.
7. [`apps/api/test/wallet-topup.integration.test.ts`](../apps/api/test/wallet-topup.integration.test.ts) — Mongo concurrency, idempotency, permission, rollback, audit, outbox, balance and ledger assertions; [`apps/api/test/wallet-topup-approval-migration.test.ts`](../apps/api/test/wallet-topup-approval-migration.test.ts) — migration collision and schema/index assertions.

## Owner review checklist

- [ ] The approval permission and network-wide finance scope are correct.
- [ ] Self-approval is prohibited as implemented.
- [ ] `topup-approval:<topupId>` is an appropriate unique idempotency key and replay semantics are correct.
- [ ] The wallet balance is incremented exactly once by the submitted integer-paise amount; safe-integer overflow is rejected.
- [ ] The `balanceAfterPaise`, credit type, top-up reference, description, creator, and timestamp stored in the ledger entry are correct.
- [ ] Ledger reads/inserts use the intended `crm_immutable` database, scoped repositories, and the runtime Mongo role's allowed permissions.
- [ ] The status change, wallet update, ledger append, audit record, and notice outbox row belong in one transaction.
- [ ] The reference normalization and global uniqueness behavior, including migration preflight, are acceptable.
- [ ] The migration validator/index and data-preserving down behavior are acceptable.
- [ ] Any requested line-level changes are listed below; no approval is implied by review of the packet alone.

## Owner decision

**Pending.** Record reviewer, date, accepted/rejected decision, and any required line-level changes here before Gate B review. Until then, Gate B remains unreviewed.
