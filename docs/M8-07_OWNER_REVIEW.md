# M8-07 owner review guide

Status: **awaiting owner review**. This is a plain-language guide, not a review outcome and not human acceptance.

## What the payout builder does

An authorized finance administrator selects pending partner withdrawal requests, builds a batch, previews/export the bank-transfer CSV, and later marks the batch paid with a bank reference. Paying a batch debits the partner wallet, appends a payout ledger entry, records an audit event, and queues the existing notification. A request cannot be selected twice, and a paid batch cannot be paid again.

## How TDS is calculated

TDS settings are administrator-managed basis points and a threshold, and are off by default until the owner’s accountant approves values. If gross paise is below the threshold, TDS is zero. Otherwise, TDS is `round-half-up(gross paise × rate basis points ÷ 10,000)`. Net paise is gross minus TDS. All values are integer paise; the stored values must satisfy `gross = TDS + net`.

These are illustrative calculations only, not production settings:

1. Gross ₹10,000 (1,000,000 paise), threshold ₹5,000, rate 10% (1,000 bps): TDS 100,000 paise (₹1,000), net 900,000 paise (₹9,000).
2. Gross ₹4,000 (400,000 paise), threshold ₹5,000, rate 10%: below threshold, TDS 0 paise, net 400,000 paise.
3. Gross 10,001 paise, threshold 1 paise, rate 333 bps: rounded TDS 333 paise, net 9,668 paise.

## What to check

- Only the finance permission can list, build, export, or pay a batch.
- Only pending, unbatched requests can be selected; duplicate selection is rejected.
- Gross, TDS, net, wallet debit, and ledger entry reconcile in integer paise.
- A second payment attempt returns the original result and does not debit again.
- Insufficient available wallet balance prevents payment without a partial debit.
- Bank references are required, trimmed, bounded, and reject line breaks.
- CSV output contains payout totals and status but no bank-account or PAN secrets.
- Forced failures roll back the batch, wallet, ledger, audit, and outbox together.
- Partner-owned reads remain actor-scoped; admin responses do not expose unnecessary secrets.
- Migration, real-Mongo concurrency, replay, rollback, and balance-bound evidence are still open unless separately recorded.

Known risks remain: TDS settings need accountant approval; external bank transfer is outside the system; off-server backup, scheduling, and owner UAT are separate release actions. Do not mark this document reviewed or owner-accepted here.

# TDS annual-basis implementation (owner review still pending)

The authorized code change calculates, per partner and Asia/Kolkata April–March year, commission credits less reversal entries. Once the basis strictly exceeds the configured threshold, tax is calculated on the whole basis with half-paisa-safe integer rounding. Each batched payout stores the financial year, basis, due, applied amount, and carry-forward shortfall; existing batched/paid applications are deducted before a new application. A per-partner/year Mongo lock serializes concurrent batch calculations. Payouts without PAN remain blocked. TDS defaults remain disabled.

This does not change wallet or ledger settlement amounts and is not approval to switch M8-07 on. Accountant confirmation is still required for section 393 timing, prior-year unpaid balances, and post-deduction reversals (see `docs/QUESTIONS.md`).

Worked examples: ₹10,000 + ₹10,000 credits remain at ₹0 TDS when the ₹20,000 threshold is not exceeded; a third ₹10,000 credit makes the basis ₹30,000 and the whole-basis 2% TDS is ₹600. A later ₹1,000 reversal makes the basis ₹29,000, so the annual due is ₹580; if ₹600 was already applied, the ₹20 excess is an accountant-controlled adjustment, not an automatic wallet mutation. Two concurrent batches serialize on the partner/FY lock, so their combined applied TDS cannot exceed the outstanding annual due.
