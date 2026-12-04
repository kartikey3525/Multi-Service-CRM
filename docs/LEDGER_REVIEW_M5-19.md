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
