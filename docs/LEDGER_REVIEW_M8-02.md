# M8-02 commission rule administration review

**Status:** Agent review under owner delegation, 2026-12-18; not a human review and not Gate C/D acceptance.

| Area            | Finding                                                                                                     | Severity | Disposition                                    |
| --------------- | ----------------------------------------------------------------------------------------------------------- | -------- | ---------------------------------------------- |
| Permissions     | CRUD/activation require `commissions.manage`; preview requires `commissions.read`.                          | Info     | Focused tests pass.                            |
| Money/rates     | Paise use `Money`; percentage preview uses integer half-up math. Existing parser permits up to 100,000 bps. | Medium   | Open for owner decision before production use. |
| Dates/overlap   | Date and overlap checks exist; concurrent overlap races were not run against real Mongo.                    | Medium   | Open evidence item.                            |
| Audit           | Create/update/activation record before/after through `AuditService`; real-Mongo atomicity was not verified. | Medium   | Open evidence item.                            |
| Preview/scoping | Preview is read-only; admin catalogue configuration is intentionally global.                                | Info     | Accepted for this bounded slice.               |
| UI              | Demo-to-API admin UI switch was deferred.                                                                   | Info     | Open follow-up, out of scope.                  |

## Evidence

- `make check` passed: lint, typecheck, unit tests, build, API integration (27/27), and Mongo authorization probe.
- Compose health checks passed; Mongo `rs0` reports a writable primary. Mongo Express has no health check.
- Real-Mongo M8-02 route workflow (403, overlap races, audit atomicity, preview no-write): **not run**.
- Browser, Playwright, responsive, and accessibility checks: **not run**; no UI switch was in scope.

This is an agent review under owner delegation, not human approval. M8-03 is a separate pure resolver slice; M8-04 remains unauthorized.
