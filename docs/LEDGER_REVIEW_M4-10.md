# M4-10 read-only ledger access review packet

**Review state: agent self-review under owner delegation; not a human review. Gate B remains unaccepted.** This slice adds an authenticated read route and finance screen. It does not change ledger writes, wallet balances, schema, or applied migrations.

## Scope inspected

`GET /api/v1/admin/ledger` returns a permission-guarded network-wide finance view. The query supports bounded pagination, deterministic ordering, credit/debit type filtering, an optional partner filter, case-insensitive description search, and exact ObjectId lookup. It omits ledger idempotency keys and actor IDs. The UI reads the route in API mode, offers filters, pagination, and current-page CSV export, and displays no mutation controls in live mode.

## Ledger paths reviewed

1. [`apps/api/src/modules/wallet/admin-ledger.controller.ts`](../apps/api/src/modules/wallet/admin-ledger.controller.ts) — lines 10–19: GET-only controller with admin `wallet.read` permission declaration and service delegation.
2. [`apps/api/src/modules/wallet/ledger.service.ts`](../apps/api/src/modules/wallet/ledger.service.ts) — lines 18–48: strict query validation (`page` >= 1, page size 1–100, supported type, 24-character partner ID, and bounded search) and response pagination metadata.
3. [`apps/api/src/modules/wallet/ledger.repository.ts`](../apps/api/src/modules/wallet/ledger.repository.ts) — lines 16–62: a `wallet.read` admin guard; escaped case-insensitive description regex; exact ObjectId fields; `scopeToActor` on both the list and count; selected display fields only; stable `createdAt`/`_id` ordering; bounded skip and limit. The intentional all-network admin read is a named permission-guarded bypass.
4. [`apps/api/src/modules/wallet/wallet.module.ts`](../apps/api/src/modules/wallet/wallet.module.ts) — controller and provider registration only.
5. [`apps/api/test/wallet-topup.integration.test.ts`](../apps/api/test/wallet-topup.integration.test.ts) — real-Mongo permission denial, network-wide admin view across partners, optional partner filtering, type and description filters, exact entry-ID match, page metadata, privacy projection, and invalid-page rejection.
6. [`apps/api/test/ledger.repository.test.ts`](../apps/api/test/ledger.repository.test.ts) — rejects partner and admin-without-`wallet.read` before repository data access.
7. [`apps/web/src/components/admin-workspace.tsx`](../apps/web/src/components/admin-workspace.tsx) and [`e2e/admin-ledger-live.spec.ts`](../e2e/admin-ledger-live.spec.ts) — live reads only, page-only CSV export, request-method assertions, responsive check, empty/error/retry states, and no live adjustment form.

## Agent self-review under owner delegation (2026-11-30)

- [x] Route is read-only (`GET`) and requires admin `wallet.read`; integration tests exercise unauthenticated, partner, and lower-role denials.
- [x] Repository independently checks the permission. The global admin view is explicitly named; both list and count use `scopeToActor(actor, filter, 'partnerId')`.
- [x] Search input is escaped before regex use; query limits are schema-validated. Exact ObjectIds match ledger-entry, partner, wallet, and reference IDs.
- [x] Ordering has a stable tie-breaker; returned columns exclude `idempotencyKey` and `createdBy`.
- [x] API-backed integration tests pass against Mongo. The exact-entry-ID assertion first failed (`0 !== 1`) and passed after adding `_id` to the exact-ID search fields.
- [x] Browser coverage verifies filter and paging requests, current-page export, no mutations, 401/403 responses, empty/error/retry, and 375 px overflow; a four-width route sweep covers 375/768/1280/1728 px.
- [x] A delayed older filter response first reproduced a race that overwrote the newest result. A request-sequence guard now prevents stale responses from changing rows, errors, or loading state; the regression passes.
- [x] No write operation, applied migration, dependency, or money behavior changed.

The delegated agent self-review found and corrected the missing exact ledger-entry `_id` search case. A separate reviewer then found two medium issues: stale responses could overwrite newer filters, and the Playwright suite did not verify 401/403 UI states. Both were fixed with tests first; a follow-up hostile review confirmed the fixes and reported no remaining findings. Reviewer attribution is a separate agent, not a human owner. No human owner review is claimed. Gate B remains open because B4 adjustments and reconciliation are not complete.
