# M5-19 completion-transition review packet

**Disposition:** Agent review under owner delegation; approved for implementation,
subject to owner override. This is not human line-by-line review and does not
accept Gate C. Decisions are intentionally mutable until replaced by a recorded
owner decision.

## Bounded scope

Implement only SPEC §5.3 `in_process` → `completed`. The assigned processor
completes an owned order after output documents are attached. One Mongo
transaction settles the existing M5-14 hold, issues the order invoice, credits
the configured commission rule, updates the redacted customer/status projection,
and appends one immutable completion event. No gateway, tax calculation, legal
interpretation, refund, payout, or new pricing policy is introduced.

## Decisions

1. **Hold settlement:** settle exactly once at completion using the persisted
   approved `pricePaise`/`basePricePaise` excluding GST. Do not recalculate from
   current catalogue settings. Decrease wallet `heldPaise` and `balancePaise` by
   that safe integer-paise amount and append one debit ledger entry.
2. **Idempotency:** use `order-completion:<orderId>` plus unique order/hold and
   invoice references. Retries and concurrent attempts return one stable result
   with no duplicate debit, invoice, commission, or event.
3. **Invoice:** issue one invoice from the immutable order/service snapshot in
   integer paise, excluding GST. Existing opaque tax metadata remains unchanged;
   M5-19 does not calculate or reinterpret tax.
4. **Commission:** apply the existing most-specific configured commission rule
   once on completion and create one integer-paise credit. Refund reversal is a
   later slice; no new payout, threshold, or tax behavior is invented.
5. **Documents/visibility:** require at least one already-attached private output
   document. Partner and customer projections expose safe metadata only, never
   storage keys, pricing, partner identity, or PII.
6. **Customer link:** mark the existing redacted status projection completed in
   the same transaction. Do not create accounts or infer consent; conversion is
   separate if the current model cannot represent it safely.
7. **Rollback/reconciliation:** order, hold, wallet, debit, invoice, commission,
   customer/status update, audit, and immutable event commit atomically. Any
   failure rolls all writes back. Successful reconciliation has no active hold;
   mismatches are flagged without automatic money repair.

## Missing-contract decisions

- **Completion permission and actor:** the assigned active processor is the only
  caller, using admin `orders.process`; the repository must require that actor,
  verify `assignedTo`, and apply `scopeToActor` to the partner-owned order. A
  finance admin is not a substitute processor unless an explicit future policy
  says so.
- **Output-document persistence/API:** documents are private file records owned
  by the order, attached before completion through a repository-backed API. The
  completion request carries document IDs, not storage keys; the repository
  verifies ownership and attachment, and responses expose metadata only.
- **Invoice boundary:** Orders calls an injected billing application service,
  which issues one `order` invoice inside the caller's Mongo session from the
  persisted hold amount. The billing repository owns invoice numbering and
  uniqueness; Orders does not access billing models directly.
- **Processor-triggered settlement authorization:** Orders calls an injected
  wallet settlement service with an internal transaction capability. The wallet
  repository performs the conditional held/balance decrement and ledger insert;
  no controller grants processors generic wallet or ledger permissions.
- **Commission integration:** the existing commission matcher is called once by
  the completion application service using the immutable service/partner
  snapshot. Its credit is integer paise and idempotency is keyed to the order;
  refund reversal remains a later transition.
- **Customer-link update:** the existing status-link projection is updated to
  `completed` in the same session. The public projection remains an allowlist of
  reference, service label, status, update time, and generic events; no PII or
  document key is exposed.

## Required evidence

Test assigned-processor authorization, actor scope, required documents, immutable
integer-paise amount, rollback at each boundary, concurrent exactly-once retries,
invoice/commission uniqueness, and reconciliation on a disposable Mongo replica
set. All partner-owned reads and writes use repositories with `scopeToActor`.

## Future blocker policy

Under the owner's delegation, this packet authorizes only the bounded scope above
and remains owner-overridable. Future blockers should use the same pattern:
smallest slice, explicit defaults, 3–6 criteria, assumptions, mutable review
status, and clear authorization. Agent decisions must never be represented as
human approval or used to accept a gate. Gate C remains open.

## Commission provider prerequisite

The current checkout does not contain a runtime commission matcher or credit
provider. Orders exposes `ORDER_COMPLETION_COMMISSION` and returns
`ORDER_COMMISSION_UNAVAILABLE` before settlement when no provider is registered.

The smallest provider contract for M5-19 is:

1. Resolve the most-specific configured rule from the immutable order, service,
   and partner snapshot.
2. Calculate a non-negative integer-paise credit without floating point.
3. Insert one order-linked commission credit in the caller's Mongo session using
   an order-scoped idempotency key.
4. Apply actor scoping to partner-owned reads and preserve rollback on errors.
5. Return the existing credit on retries and concurrent duplicate requests.

Owner review is required for matcher precedence, source amount, credit
destination, idempotency key, and ledger entry shape. No provider is approved or
registered until those decisions are recorded. Gate C remains open.
