# M5-14 wallet hold review packet

**Status:** The owner reported completing the line-by-line review and authorized implementation within the reviewed scope. The owner approved the design as written on 2026-12-04 and confirmed the approved base price excluding GST. Gate C remains open.

## Proposed bounded change

Implement only the SPEC §5.3 `draft` → `submitted` transition for an already-persisted order. Submission must re-check that the service has approved live pricing and the order's exact form version remains approved. It then reserves the approved order amount against the submitting partner's available wallet balance, changes the order state, and appends the immutable order event in one Mongo transaction. Insufficient funds or unavailable/unapproved configuration leaves all records unchanged. Repeated and concurrent submissions have one effective result. Redis is not used.

Submission creates a reservation only. The scope includes protecting reserved funds from existing finance adjustment debits and reconciling reservations against their source records. Order completion, settlement, release, invoicing, commissions, payouts, refunds, tax calculation, production-price creation, and changes to the existing approval gates remain outside this slice.

## Accounting proposal for review

1. Treat `wallets.heldPaise` as reserved funds. A new hold increases `heldPaise` and reduces available funds (`balancePaise - heldPaise`); it does not decrease `balancePaise` or append an immutable ledger debit at submission.
2. Store the hold as an order-linked record in Mongo, in integer paise, with a unique order reference to prevent duplicate reservation. The hold record, wallet compare-and-set, order transition, and append-only `order_events` entry commit in the same Mongo transaction.
3. Use the approved service `basePricePaise` excluding GST, in integer paise.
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

## Wallet interactions to review before enabling holds

- Finance adjustment debits currently check `balancePaise` alone in `WalletRepository`. The proposed design requires the debit and reservation writes to atomically enforce `balancePaise - heldPaise >= amountPaise` on the same wallet. For example, a wallet with 10,000 paise and a 7,000 paise hold must reject a 4,000 paise finance debit. A concurrent 7,000 paise hold and 4,000 paise debit on that wallet must never both succeed.
- Reconciliation currently reports every positive `heldPaise` as `orphan_hold`. The proposed design compares it with the sum of active order holds for the same wallet and partner. A matching hold must produce no orphan alert. A missing or mismatched hold must still be flagged. Include these checks in the same reviewed slice so enabling holds cannot create false alerts or hide discrepancies.

Compare the wallet and active holds from one consistent database view so a concurrent submission cannot create a false mismatch. Flag discrepancies in either direction, including active hold records against a zero wallet reservation. Persist the amount and approved price revision on the successful hold so retries return the original result even after a catalogue price change. Use a conditional wallet write and a single MongoDB transaction for the related order, wallet, hold, and event writes. See [MongoDB atomicity guidance](https://www.mongodb.com/docs/manual/core/write-operations-atomicity/) and [transaction read concerns](https://www.mongodb.com/docs/manual/core/transactions/).

**Proposed rollout:** Keep live reservation writes disabled until a reviewed release or settlement path is available. Verify the transition and wallet safeguards with isolated test wallets. This avoids tying up real balances while the later B6 lifecycle steps are unavailable.

## Owner decision record

- Review completion: The owner reported completing the line-by-line review.
- Review disposition: Approved as written on 2026-12-04.
- Exact hold amount: The approved `basePricePaise` excluding GST.
- Implementation authorization: The owner authorized implementation within the reviewed scope. Gate C remains open.
