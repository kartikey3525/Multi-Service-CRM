## Decisions (owner-approved 2026-12-08)

**Status:** Approved by the project owner after line-by-line review. This does
not accept Gate C.

### Owner decision (verbatim, 2026-12-08)

"I approve the six decisions, the rejection reason and visibility rules, the acceptance criteria and the assumptions in the M5-20 decisions section, with the amendments below:

1. Only the assigned active processor with orders.process may reject.
2. Release uses the persisted integer-paise hold amount, never a recalculation.
3. The wallet mutation preserves the balance/held invariant found in the M5-14 model.
4. One immutable order_hold_release ledger entry is required, with idempotencyKey order-rejection:<orderId> and a unique index on (orderId, type).
5. All writes commit in one transaction; concurrent retries produce exactly one release and one stable result.
6. Reconciliation flags mismatches and never auto-repairs.
   Amendments:
   A. Inside the transaction, move the hold from active to released with a conditional update matching hold, order, partner and wallet. Update the order only if its status and assignedTo still qualify. A wallet heldPaise check alone is not enough.
   B. On ORDER_HOLD_MISMATCH, abort the rejection, then persist the reconciliation flag outside the aborted transaction, without duplicates.
   C. Strip control characters, then trim, then check the 1-500 character length.
   D. An authorized replay of an already rejected order returns the original result before the status check and does not overwrite the reason.
   I authorize implementation of M5-20 for this bounded scope. This does not accept Gate C."

The owner decision replaces the pending/agent-only authorization for this
scope. The implementation remains limited to the reviewed rejection and hold
release behavior.

1. **Authorization:** only the assigned active processor holding admin
   `orders.process` may reject. The repository requires the actor, verifies
   `assignedTo`, and applies `scopeToActor`. A non-assigned processor gets 404, a
   partner gets 403, and a finance admin is not a substitute. An order with no
   `assignedTo` cannot be rejected in this slice (assignment is a separate
   transition). Allowed from `assigned` and `in_process` always, and from
   `submitted` only if `assignedTo` is already set to the actor.
2. **Release amount:** the persisted hold amount in integer paise from the order
   snapshot. Never recalculate from current catalogue or rule data.
3. **Wallet mutation:** the implementer first reads the M5-14 wallet model and
   records whether `balancePaise` includes held funds. Default (matches M5-19):
   it does, so release is a conditional update filtered on
   `{walletId, partnerId, heldPaise >= amount}` doing `heldPaise -= amount`
   only. `balancePaise` is unchanged and available funds rise by `amount`. If the
   model keeps held funds outside `balancePaise`, use `heldPaise -= amount` and
   `balancePaise += amount`. Either way the compare-and-set must match exactly one
   wallet, and the test asserts the invariant for the model found.
   - Already released with the same order: return the existing result (idempotent replay).
   - Hold missing, or partner/wallet mismatch: fail with `ORDER_HOLD_MISMATCH` (409),
     roll back the whole rejection, flag for reconciliation, never auto-repair.
4. **Ledger boundary:** yes, write one immutable `order_hold_release` entry:
   `{ _id, walletId, partnerId, orderId, holdId, type: "order_hold_release",
amountPaise, idempotencyKey: "order-rejection:<orderId>", createdAt }`, with a
   unique index on (`orderId`, `type`). This keeps the audit trail consistent
   with the M5-14 hold and M5-19 debit. It is not a refund, payment, or payout.
5. **Atomicity and retries:** order status, rejection reason, hold state, wallet
   mutation, ledger entry, audit record, and the immutable `order_rejected`
   event commit in one Mongo transaction. Any failure rolls back all of it.
   Concurrent retries return one stable result with no duplicate write.
6. **Reconciliation:** a successful rejection leaves no active hold for the
   order. Mismatched synthetic holds are reported without automatic repair.

### Rejection reason and visibility

- The reason is trimmed, 1–500 characters, and non-empty. Reject with
  `ORDER_REJECTION_REASON_REQUIRED` otherwise, and strip control characters.
- The full reason is stored in the audit record and admin-visible event only.
  Partner and customer projections show only the generic status `rejected` and
  a generic event, with no reason text, pricing, storage keys, or PII.

### Acceptance criteria

1. Authorization matrix: assigned processor succeeds, other processor gets 404, partner gets 403, unassigned order is refused.
2. Release uses the persisted integer amount, and a changed catalogue price has no effect.
3. Wallet invariant holds for the model found, with missing, mismatched, and already-released holds handled as above.
4. Forced failure at each boundary (order, hold, wallet, ledger, audit, event) rolls everything back.
5. 20+ concurrent rejections produce exactly one release, one ledger entry, and one event, with an identical result on every call.
6. Reconciliation shows no active hold after success and flags synthetic mismatches without repair.

### Assumptions the owner may override

- Customer status projection is updated to `rejected` in the same session only if the existing allowlist projection already supports it. Otherwise it is left untouched and documented.
- Rejected orders are terminal, with no reopen in this slice.
