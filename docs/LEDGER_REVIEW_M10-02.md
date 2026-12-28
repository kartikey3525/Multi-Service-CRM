# M10-02 delegated money review

This is an agent review under the owner's delegation; it is not a human review and
must not be treated as owner acceptance.

- Integer paise: client invoice rules reject fractional/unsafe values and derive all
  subtotals and GST through the shared `Money`/`calculateLineGst` helpers.
- Idempotency/concurrency: the partner/year sequence has a unique compound index and
  uses an atomic Mongo increment; invoice numbers are unique per partner.
- Transactions: this bounded slice has no wallet or ledger mutation and therefore no
  money transaction to commit or roll back; sequence/invoice atomicity remains a
  follow-up real-Mongo check.
- Actor scoping: client and invoice reads/writes require partner `invoices.read` and
  constrain `partnerId`; foreign client IDs are not accepted.
- Audit/rollback: no ledger or audit record is changed in this slice; the migration
  down path removes only the named indexes and preserves records.
