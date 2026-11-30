# M4-06 ledger line-by-line review packet

**Review state: agent self-review complete under owner delegation (2026-11-30, pass). Gate B is not accepted.** This packet records a delegated engineering review, not a review performed by a human owner. It identifies the ledger-affecting implementation for approval of a pending wallet top-up.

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

- [x] The approval permission and network-wide finance scope are correct.
- [x] Self-approval is prohibited as implemented.
- [x] `topup-approval:<topupId>` is a deterministic unique idempotency key and replay returns the existing entry.
- [x] The wallet balance is incremented exactly once by positive safe integer paise; overflow is rejected.
- [x] Ledger entry balance, credit type, reference, description, creator, and timestamp derive from the approved top-up and transaction.
- [x] Ledger reads/inserts use `crm_immutable`, repositories, and a runtime role limited to find/insert; `make mongo-probe` denied update/delete on both audit and ledger collections.
- [x] Status, wallet update, ledger append, audit, and notice outbox write share a Mongo transaction; integration tests verify rollback and concurrent replay.
- [x] Reference normalization is globally unique and the migration preflights collisions before backfill/index creation.
- [x] The migration validator/index and data-preserving down behavior match the intended model; validators are not treated as write authorization.
- [x] The review findings and fixes are recorded below; this delegated review does not claim that a human owner reviewed the change.

## Agent self-review under owner delegation (2026-11-30)

An independent hostile review found two evidence gaps, both fixed before this review was marked complete:

1. **Balance reconciliation test fixture:** the previous integration fixture began with a wallet at 98,765 paise but no corresponding ledger history. The test now inserts a synthetic opening credit and asserts the sum of the owner's immutable credits less debits equals the wallet balance after approval. The new assertion was run red first (`2,751 !== 101,516`) and passed after the fixture correction.
2. **Database-level immutable collection permissions:** the previous authorization probe exercised only `audit_log`. It now also confirms the runtime role can find `ledger_entries` and is denied update/delete attempts against both immutable collections. The local probe passed. The checks use the runtime app identity, not the migrator/root integration identity.

The remaining reviewed paths were judged sound: permission and named admin finance bypass, self-approval rejection, deterministic idempotency, safe integer-paise validation and overflow guard, transaction boundary/rollback, duplicate-reference preflight, append-only repository usage, and privacy-minimal approval notice. The independent reviewer did not report other findings. The migration's schema validator is not itself considered an immutability control; the runtime Mongo grants provide that control.

The independent reviewer initially flagged the missing ledger `insert` evidence. I updated the probe to inspect the runtime user's effective `crm_immutable` privileges and require `find` plus `insert`, with no `update` or `remove`; the observed `crm_app` grant is database-scoped and contains exactly `find` and `insert`. The independent reviewer confirmed that follow-up closes the evidence gap and found no additional issue.

A later hostile review found that the probe selected only the first matching privilege grant, so split grants could conceal a later unsafe action. The probe now unions actions from every database-wide or `ledger_entries` grant for `crm_immutable` and fails closed unless that union is exactly `find` plus `insert`. New Node tests cover split safe grants, an unrelated collection grant, and an unsafe database-wide grant. Both tests pass; `node --check scripts/probe-mongo-authorization.js` also passes. This was a gap in the probe's evidence logic, not evidence that the current MongoDB runtime role had excess privileges. The runtime probe itself was rerun separately after the fix; see the dated verification entry in `STATUS.md`.

**Disposition: Agent self-review complete, owner delegation, pass.** Reviewer attribution: `Agent self-review under owner delegation (2026-11-30)`. No human reviewer is claimed. Gate B remains open because the remaining B4 acceptance work is incomplete; this review alone does not accept the gate.
