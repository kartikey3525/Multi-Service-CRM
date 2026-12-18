# M8-04 commission engine review

**Status:** Agent review under owner delegation, 2026-12-18; not a human review and not Gate C/D acceptance.

| Area               | Finding                                                                                                                                                                                | Severity | Disposition                                                                |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | -------------------------------------------------------------------------- |
| Single credit path | `ORDER_COMPLETION_COMMISSION` resolves to `CommissionEngineService`; completion calls that provider once, so no second engine path credits the same order.                             | Info     | Accepted                                                                   |
| Transactionality   | Entry creation, wallet credit, ledger append, and order completion receive the caller's Mongo session.                                                                                 | High     | Open: dedicated forced-failure rollback with upline entries remains unrun. |
| Idempotency        | Partner key remains `order-commission:<orderId>`; uplines use `commission:<orderId>:<partnerId>:<level>`. Compound `(orderId, partnerId, type)` index permits one entry per recipient. | Medium   | Open: dedicated concurrent upline workflow remains unrun.                  |
| Money              | Resolver uses shared BigInt half-up basis-point math and safe integer paise; no floating point.                                                                                        | Info     | Accepted                                                                   |
| No-match behavior  | Missing rule or wallet skips that recipient without failing completion.                                                                                                                | Info     | Accepted; fail-closed upline interpretation recorded in item 77.           |
| Actor scope        | Commission reads use `scopeToActor`; partner and downline reads are permission guarded.                                                                                                | Info     | Accepted for this slice                                                    |
| Reconciliation     | Existing reconciliation can flag wallet/ledger anomalies; commission-entry/credit mismatch evidence was not run.                                                                       | Medium   | Open evidence item.                                                        |

## Evidence

- Focused M8-04/resolver unit tests: 24/24 passed.
- Root lint, typecheck, and unit tests: passed; API 119 passed, 11 Mongo-only skipped.
- Real-Mongo M5-19 provider workflow: 1/1 passed; exact amount was 50 paise from a 1,000-paise source at 500 bps, with one entry/credit and balance 10,050 paise after replay.
- Real-Mongo catalogue/order workflow: 17/17 passed.
- Dedicated upline concurrency, forced rollback, and commission reconciliation mismatch workflow: not run.

No blocking defect was identified within the bounded M8-04 implementation. M8-05 is a read-only API/UI slice; M8-06 remains unauthorized.
