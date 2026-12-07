# M5-20 order rejection and hold-release review packet

**Status:** Proposed scope; implementation blocked pending owner line-by-line review and authorization.

## Bounded scope

Implement only the SPEC §5.3 transition `submitted`/`assigned`/`in_process` → `rejected` for an assigned processor. The transition would record a trimmed rejection reason and one immutable `order_rejected` event, release the persisted order hold exactly once, and expose only redacted status/event metadata to the partner. No refund, payment, tax, commission, payout, customer conversion, or Gate C acceptance is included.

## Decisions required before code

1. **Authorization:** confirm that only the assigned active processor with `orders.process` may reject; other processors receive 404 and partners receive 403.
2. **Release amount:** confirm that release uses the persisted integer `pricePaise`/hold amount from the order snapshot, never current catalogue data.
3. **Wallet mutation:** confirm the atomic compare-and-set (`heldPaise -= amount`, `balancePaise += amount`) and the behavior when the hold is missing, already released, or has a mismatched partner/wallet.
4. **Ledger boundary:** confirm whether release creates an immutable `order_hold_release` ledger entry. If yes, approve its entry shape, idempotency key (`order-rejection:<orderId>`), and uniqueness rule; if no, explicitly authorize the reservation-only wallet mutation.
5. **Atomicity and retries:** confirm that the order, hold, wallet mutation, optional ledger entry, audit, and immutable event commit in one Mongo transaction; forced failures and concurrent retries must leave one stable result and no duplicate writes.
6. **Reconciliation:** confirm that a successful rejection leaves no active hold and that mismatched synthetic holds are reported without automatic repair.

Owner authorization: **pending**. Gate C remains open. This packet is an agent-prepared proposal under delegation, not human approval.
