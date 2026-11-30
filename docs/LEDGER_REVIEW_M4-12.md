# M4-12 wallet reconciliation review

## Attribution and disposition

**Agent review under owner delegation (2026-11-30): pass.** This is an agent self-review with an independent hostile second pass, not a human owner review. The owner explicitly delegated B4 engineering reviews and Gate B disposition in the task instructions. The review was completed against the M4-12 working tree before its task commit; the resulting commit is identified in Git history as `M4-12: add read-only wallet reconciliation`.

## Scope

The feature is a permission-guarded, read-only finance reconciliation of stored wallet balances against immutable ledger entries. It persists operational alert fingerprints and an audit event, but does not change wallet balances or `crm_immutable.ledger_entries`.

## Ledger-related paths reviewed

| File and lines                                                                  | Review                                                                                                                                                                                                                            |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api/src/modules/wallet/admin-wallet-reconciliation.controller.ts:19-37`   | Both run and alert-list endpoints require admin `wallet.read`.                                                                                                                                                                    |
| `apps/api/src/modules/wallet/wallet-reconciliation.service.ts:42-50, 81-181`    | Admin permission is rechecked; arithmetic accumulates integer paise with `bigint`, bounds values to safe integer range, and never writes wallet or ledger documents.                                                              |
| `apps/api/src/modules/wallet/wallet-reconciliation.service.ts:193-259`          | Duplicate references are grouped within each wallet as required by `QUESTIONS.md` item 42. Top-up/adjustment records count as valid only when approved and attached to the scanned wallet; invalid findings expose a reason code. |
| `apps/api/src/modules/wallet/wallet-reconciliation.service.ts:276-320`          | Result records disclose scan counts and bounded continuation; alert persistence and audit write share a Mongo transaction.                                                                                                        |
| `apps/api/src/modules/wallet/wallet-reconciliation.repository.ts:20-60, 62-110` | Wallet, ledger, business-record, alert-upsert, and alert-read operations are repository-contained, permission-checked, and apply `scopeToActor`. Network-wide access is a named finance-admin path.                               |
| `apps/api/src/modules/wallet/wallet-reconciliation.models.ts`                   | Alert documents are mutable operational records in `crm`; they contain no money-changing operation.                                                                                                                               |
| `apps/api/migrations/202611300021-wallet-reconciliation-alerts.js:4-64`         | Strict validator and unique fingerprint/query indexes are additive; rollback removes only indexes and preserves alert records. No applied migration was edited.                                                                   |

## Invariant checklist

- [x] No ledger insert, update, delete, or wallet-balance mutation exists in this feature.
- [x] Amount derivation uses integer paise (`bigint`) and omits unsafe/partial totals.
- [x] Finance reads require admin `wallet.read`; repository access uses `scopeToActor`.
- [x] Each run is bounded to 500 wallets, 500 ledger entries, and 500 persisted alerts; incomplete results carry manual-follow-up state.
- [x] Duplicate references are grouped per wallet, matching the accepted item 42 text. A cross-wallet duplicate finding was raised in review and explicitly dispositioned as outside this criterion.
- [x] Top-up and adjustment references must resolve to an approved record with the same wallet ID.
- [x] Alerts are fingerprint-upserted; the run audit is transactional with alert persistence.
- [x] Test fixtures are synthetic and isolated to a throwaway `crm_test_*` database.
- [x] No secrets, external payment processing, outbound mail, tax/legal interpretation, or new dependency was added.

## Tests and review evidence

- `make api-test` passed 9/9 real-Mongo integration tests. The reconciliation test covers unauthenticated/partner/lower-role denial, integer-paise comparison, orphan holds, same-wallet duplicate references, missing/pending/rejected/misassociated business records, alert deduplication, cap/continuation behavior, audit records, and unchanged wallet/ledger records.
- `make check` passed root lint, typecheck, unit tests, builds, API integration, and `make mongo-probe`. The immutable runtime identity remains find/insert only; update/delete on immutable audit and ledger collections are denied.
- Migration validator/index tests pass in the API unit suite. A read-only local Mongo changelog query confirmed `202611300021-wallet-reconciliation-alerts.js` is recorded.
- Focused Playwright and route/responsive checks passed 14/14, including report loading/retry/manual-follow-up, invalid-reference explanation, queue loading skeleton, and the route sweep at 375/768/1280/1728 CSS pixels.
- The independent hostile reviewer rechecked invalid-reference status/wallet validation, scope/caps/no-mutation, and the within-wallet duplicate criterion; it found no remaining actionable findings and ran no tests.

## Findings and fixes

The first hostile pass found that any existing top-up or adjustment record counted as valid regardless of approval status or wallet association. The real-Mongo regression first failed (five alerts instead of nine); the repository now selects the minimal `_id`, `walletId`, and `status` fields, and the service flags missing, unapproved, or mismatched records. A Playwright regression found the UI omitted the new safe reason code; it now displays a localized explanation. The second hostile pass found no remaining actionable issue. It also suggested cross-wallet duplicate detection; criterion 3 in item 42 explicitly says “within one wallet,” so no broader cross-wallet requirement was introduced.

## Gate disposition

Gate B is **accepted by agent review under owner delegation on 2026-11-30; not human approval**. The B4 review packets and evidence are summarized in `docs/STATUS.md`.
