# M4-11 wallet-adjustment ledger review

**Disposition: Agent review under owner delegation (2026-11-30; implementation delivered in the M4-11 commit recorded in `STATUS.md`). No human review is claimed.** The separate hostile review found and verified fixes for the findings below. Gate B remains open until M4-12 is complete and all B4 evidence is reconciled.

## Scope

Finance admins with `wallet.adjust` can request a pending manual credit, manual debit, or correction for an active partner wallet. A different finance admin must decide. Approval atomically transitions the request, changes available balance by positive integer paise without overdraft or overflow, appends exactly one immutable ledger record, records audit, and queues one privacy-minimal outbox notice. Rejection is terminal, auditable, retains the reason and changes no wallet or ledger balance. An insufficient-balance approval remains pending so another reviewer can reject it. No gateways, real money transfers, fees, limits, tax rules, or automatic balance repair are included.

## Ledger paths reviewed

1. [`wallet-adjustment.service.ts`](../apps/api/src/modules/wallet/wallet-adjustment.service.ts#L137-L183) — validates and transactionally creates request plus audit; lines 186–293 perform maker-checker approval, wallet delta, immutable append, audit, outbox and idempotent replay; lines 295–338 reject in a transaction and audit safe decision metadata.
2. [`wallet-adjustment.repository.ts`](../apps/api/src/modules/wallet/wallet-adjustment.repository.ts#L19-L135) — only repository touching adjustment model; all reads/writes require admin `wallet.adjust` and apply `scopeToActor`.
3. [`wallet.repository.ts`](../apps/api/src/modules/wallet/wallet.repository.ts#L279-L348) — scoped active-wallet selection and atomic safe-paise `findOneAndUpdate`; debit predicate requires sufficient balance, credit predicate prevents safe-integer overflow.
4. [`ledger.service.ts`](../apps/api/src/modules/wallet/ledger.service.ts#L67-L87) — approved ledger response projection excludes internal idempotency key and actor identifier; lines 127–153 derive an adjustment entry from the persisted request and resulting wallet balance.
5. [`ledger.repository.ts`](../apps/api/src/modules/wallet/ledger.repository.ts) — guarded append-only insert, deterministic `wallet-adjustment:<requestId>` key, scoped request lookup, and duplicate protection via the existing unique ledger key index.
6. [`202611300018-wallet-adjustments.js`](../apps/api/migrations/202611300018-wallet-adjustments.js), [`202611300019-wallet-adjustment-rejections.js`](../apps/api/migrations/202611300019-wallet-adjustment-rejections.js), and [`202611300020-wallet-adjustment-decision-invariant.js`](../apps/api/migrations/202611300020-wallet-adjustment-decision-invariant.js) — collection/index creation, rejected status, and strict database validator requiring reviewer/timestamp for approved rows and reviewer/timestamp/non-empty note for rejected rows. Applied migrations 018 and 019 were not edited.
7. [`wallet-adjustment.integration.test.ts`](../apps/api/test/wallet-adjustment.integration.test.ts) — real-Mongo permissions, scoped partner targeting, safe paise, maker-checker, audit/outbox rollback, no-overdraft/rejection recovery, replay/concurrency, validator, and 100 concurrent debits.
8. [`admin-wallet-adjustments.spec.ts`](../e2e/admin-wallet-adjustments.spec.ts) and [`admin-topup-pagination.spec.ts`](../e2e/admin-topup-pagination.spec.ts) — finance success/denial/empty/error/reject interactions, queue loading skeleton, and responsive coverage.

## Invariant checklist

- [x] Only the existing admin `wallet.adjust` permission may use adjustment endpoints; partners and lower-role users receive 403; requester cannot approve or reject their own request.
- [x] Every adjustment and wallet query is inside a repository and contains `scopeToActor(actor, ..., 'partnerId')`; the network-wide admin list is explicitly guarded and still passes through the scope helper.
- [x] Amounts are positive safe integer paise. The database's unique ledger idempotency index and the deterministic request key prevent duplicate posting.
- [x] Wallet balance changes use an atomic predicate and integer `$inc`; concurrent debit approvals cannot overdraft. The 100-debit integration ends at zero, every ledger balance is non-negative, and credits-minus-debits equals the wallet.
- [x] Status, wallet, ledger append, audit, and outbox share a Mongo transaction. Injected audit/outbox failures and retry paths verify rollback/replay behavior.
- [x] Existing ledger entries are never changed or deleted. Adjustment approval only appends a compensating `adjustment` entry.
- [x] Audit carries actor attribution from `AuditService` and records partner, direction, reason code, and amount; free-text notes are omitted from audit/outbox. Approval response omits internal idempotency and creator fields.
- [x] Rejection records reviewer, time, and bounded decision note. A balance failure leaves the request pending and the distinct reviewer can resolve it; rejection makes no ledger entry.
- [x] Mongo validation prevents approved/rejected terminal states without required decision metadata. Migrations preserve existing records and are forward-only for these durable decisions.

## Hostile review findings and fixes

The separate reviewer found: approval returned `idempotencyKey`/`createdBy`; overdraft failures left requests with no resolution action; rejection audit omitted amount/direction/reason code; and Mongo validation allowed terminal status without full decision metadata. These were fixed with a response allowlist, a guarded reject path for pending requests, safe audit decision fields, and migration 020. A further review found approved rows also needed database-required approver/timestamp fields; migration 020 and the real-Mongo invalid-approved fixture now cover that branch. The final hostile re-review reported no remaining findings. Reviewer was a separate agent; no human owner review is claimed.

## Verification evidence

- Red-first evidence: the real-Mongo suite first failed because the rejection audit lacked `direction`; the decision-migration unit test first failed because migration 020 did not exist. Both regressions pass after fixes.
- `make check` — passed on 2026-11-30: lint, typecheck, shared/API/web tests, all workspace builds, API/Mongo integration (8/8), and `make mongo-probe` (runtime `crm_app` ledger access find+insert; immutable ledger/audit update/delete denied).
- `make migrate-dev` — applied `202611300020-wallet-adjustment-decision-invariant.js` to the existing development Mongo database after migration unit and isolated real-Mongo validator tests. No volume was removed or recreated.
- `pnpm exec playwright test e2e/admin-wallet-adjustments.spec.ts e2e/admin-topup-pagination.spec.ts e2e/ui-route-audit.spec.ts --workers=1` — passed 11/11. Route audit covered all 60 routes at 375/768/1280/1728 CSS px; no page overflow or console/page errors. Adjustment and finance queue cases cover success, permission states, empty/error, loading, and decision dialogs.
- No manual browser inspection, screenshot capture, or comprehensive assistive-technology audit was performed. Playwright semantic/name checks are not a full accessibility audit.
