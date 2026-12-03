# M5-14 wallet hold review packet

**Status:** Proposed design awaiting owner line-by-line review and explicit authorization. No M5-14 code has been written. This packet does not accept Gate C.

## Proposed bounded change

Implement only the SPEC §5.3 `draft` → `submitted` transition for an already-persisted order. Submission must re-check that the service has approved live pricing and the order's exact form version remains approved. It then reserves the approved order amount against the submitting partner's available wallet balance, changes the order state, and appends the immutable order event in one Mongo transaction. Insufficient funds or unavailable/unapproved configuration leaves all records unchanged. Repeated and concurrent submissions have one effective result. Redis is not used.

No order completion, debit, invoice, commission, payout, refund, tax calculation, production-price creation, or change to the default-closed service/form approval gates is included.

## Accounting proposal for review

1. Treat `wallets.heldPaise` as reserved funds. A new hold increases `heldPaise` and reduces available funds (`balancePaise - heldPaise`); it does not decrease `balancePaise` or append an immutable ledger debit at submission.
2. Store the hold as an order-linked record in Mongo, in integer paise, with a unique order reference to prevent duplicate reservation. The hold record, wallet compare-and-set, order transition, and append-only `order_events` entry commit in the same Mongo transaction.
3. Provisional amount source is the already-approved service `basePricePaise`, in integer paise. No tax calculation is introduced. This amount rule requires owner confirmation because SPEC §5.4 describes service price excluding GST while §5.3 does not define whether a hold includes any tax amount.
4. Do not release or settle this hold in M5-14. Those later transitions need their own acceptance and review. The order remains `submitted` until a later B6 task implements the next SPEC edge.
5. All wallet and order reads/writes remain in repositories. Partner operations derive the partner from the Actor and use `scopeToActor`; no caller-supplied partner ID can select a wallet. Money uses safe integer paise only.

## Files and invariants requiring owner review before implementation

The owner should review the proposed financial behavior at each relevant layer before authorizing code changes:

- `apps/api/src/modules/wallet/ledger.service.ts` — confirm whether a reservation changes the immutable ledger. The proposal says no ledger entry is posted at hold time.
- `apps/api/src/modules/wallet/wallet.repository.ts` and `wallet.models.ts` — review `heldPaise`, available-balance arithmetic, atomic no-overdraft update, and rollback behavior.
- `apps/api/src/modules/orders/orders.service.ts` and `orders.repository.ts` — review atomic submission and order/hold reference semantics.
- `apps/api/src/modules/orders/models.ts` plus the new hold model/migration — review integer-paise validator, unique order reference, partner ownership, and transaction behavior.
- `apps/api/src/modules/wallet/wallet-reconciliation.service.ts` — review how an order hold is distinguished from unattributed holds and how order references become verifiable.
- Tests — require partner 401/403 and cross-partner 404, exact approved service/form gate behavior, unavailable configuration default-closed, low-balance no-op, concurrent idempotency, atomic rollback, no overdraft, no premature ledger debit, and reconciliation consistency.

## Owner decisions requested

1. Approve or reject using `heldPaise` as the reservation with no ledger entry until completion.
2. Confirm the provisional hold amount is the approved `basePricePaise` excluding GST, or state the exact alternative integer-paise source. No tax calculation will be inferred.
3. Confirm a separate order-hold record with unique `orderId` is acceptable and that M5-14 must not implement release/settlement.
4. Authorize M5-14 implementation after line-by-line review. This authorization does not by itself accept Gate C.
