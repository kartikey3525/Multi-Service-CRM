# M8-06 partner payout request review

**Status:** Agent review under owner delegation, 2026-12-18; not a human review and not Gate C/D acceptance.

| Area                | Finding                                                                                                                                                    | Severity | Disposition                                                                                 |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | -------: | ------------------------------------------------------------------------------------------- |
| Minimum setting     | Creation requires an approved positive `minimumPayoutPaise` and fails closed with `PAYOUTS_NOT_ENABLED`; no production value is invented.                  |     Info | Accepted                                                                                    |
| 2FA and eligibility | Fresh partner step-up verification is required; active status and bank/PAN presence are checked without returning or logging secrets.                      |     Info | Accepted                                                                                    |
| Integer paise       | Amounts, credits and committed requests require safe non-negative integers; overflow and fractions are rejected.                                           |     Info | Accepted                                                                                    |
| Balance bound       | Available commission credits are reduced by pending/batched/paid requests; a settings-row write serializes concurrent transactions before the final check. |   Medium | Accepted with regression evidence required                                                  |
| Idempotency         | `(partnerId,idempotencyKey)` is unique; same-body replay returns the first safe result and changed amount conflicts.                                       |   Medium | Open: dedicated real-Mongo concurrent workflow remains to be run                            |
| Actor scope         | Partner reads and eligibility use `scopeToActor`; responses redact internal IDs and bank/PAN fields.                                                       |     High | Fixed in `M8-06 fix:` follow-up by routing payout persistence through repository boundaries |
| Audit/outbox        | Request, audit and existing email outbox writes share the Mongo transaction; failure must roll back all three.                                             |   Medium | Open evidence item                                                                          |

The review found no unresolved money-rule ambiguity. The required follow-up is repository-boundary cleanup and focused real-Mongo concurrency/rollback evidence. This review is not human owner approval.
