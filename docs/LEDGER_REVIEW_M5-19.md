## Commission provider contract decisions (agent review under owner delegation)

**Status:** Proposed by agent under owner delegation; approved for implementation
of the bounded provider below, subject to owner override. Not human line-by-line
review. Does not accept Gate C. Mutable until replaced by a recorded owner decision.
Prior text in "Commission provider prerequisite" is superseded by these decisions
only where they overlap.

### Decisions

1. **Matcher precedence (most specific wins):** match on the immutable order
   snapshot in this order: (a) service + partner, (b) service + partner tier,
   (c) service only, (d) partner only, (e) global default rule. Only active rules
   effective at the order's `approvedAt` are eligible, not at completion time.
   If two rules tie at the same specificity, choose the one with the latest
   `effectiveFrom`, then the lowest `_id`. If no rule matches, complete the order
   with a zero-paise credit and record `commissionRule: null`. Do not invent a
   default rate and do not block completion on a missing rule.
2. **Immutable source amount:** the persisted order `pricePaise`/`basePricePaise`
   excluding GST, the same amount used for hold settlement. Never read current
   catalogue or rule-table amounts at completion for the base.
3. **Credit destination:** the owning partner's wallet commission ledger
   (credit entry of type `commission`, linked by `orderId`). The credit is
   recorded as a ledger credit on the partner wallet and does not increase
   `heldPaise`. Whether commission is withdrawable or payout-eligible is out of
   scope. Do not add payout, threshold, or tax behavior.
4. **Integer-paise calculation:** the rule's rate is stored as integer basis
   points (1 bp = 0.01%). `credit = floor(sourcePaise * rateBps / 10000)` using
   BigInt or a verified safe-integer path with an explicit overflow check. No
   floating point. A flat-amount rule uses its integer paise directly. Reject
   negative, non-integer, or unsafe-integer inputs with
   `ORDER_COMMISSION_INVALID`, rolling back the whole completion.
5. **Idempotency key:** `order-commission:<orderId>`, with a unique index on
   (`orderId`, `type: "commission"`). A retry or concurrent duplicate returns the
   existing credit unchanged: same id, amount, and rule reference.
6. **Ledger entry shape:**
   `{ _id, walletId, partnerId, orderId, type: "commission", direction: "credit",
amountPaise, sourcePaise, rateBps | flatPaise, ruleId | null, ruleVersion,
idempotencyKey, createdAt, session-linked }`. The entry is immutable.
   Refund reversal is a later transition and will add a separate linked entry
   rather than mutating this one.
7. **Actor scope and transaction:** the provider is called only by the Orders
   completion application service inside its Mongo session. Partner-owned reads
   use repositories with `scopeToActor`. It has no controller or route, and no
   caller outside Orders. Any failure rolls back the full completion
   (hold, debit, invoice, commission, projection, event).

### Provider contract (registered via `ORDER_COMPLETION_COMMISSION`)

    interface OrderCompletionCommission {
      credit(input: {
        orderSnapshot: ImmutableOrderSnapshot;   // orderId, serviceId, partnerId, tier, approvedAt, sourcePaise
        session: ClientSession;
        actor: AuthenticatedActor;
      }): Promise<{ commissionId: string; amountPaise: number; ruleId: string | null; replayed: boolean }>;
    }

### Acceptance criteria

1. Precedence tests cover each level, tie-breaks, `approvedAt`-based effectivity, and no-match returning a zero credit.
2. Calculation tests use integer bps, flooring, flat rules, zero, max-safe-integer overflow, and reject invalid input without floats.
3. Exactly one credit under 20+ concurrent completions on a replica set, with the same result returned on every replay.
4. Injected failure after the commission insert rolls back the order, hold, debit, invoice, and event.
5. Partner isolation: no cross-partner read or credit, and no non-assigned-processor access.
6. Reconciliation flags a mismatch without automatic repair, and `ORDER_COMMISSION_UNAVAILABLE` still returns when no provider is registered.

### Assumptions the owner may override

- Rules are stored with integer bps, `effectiveFrom`/`effectiveTo`, and a version. If the existing rule schema differs, adapt the provider to it rather than changing the schema.
- A zero credit on no matching rule is preferred over blocking. Override if you want completion blocked instead.
