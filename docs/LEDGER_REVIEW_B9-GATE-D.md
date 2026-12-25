# Delegated review — B9 Gate D wallet hydration fix

This is an agent review under the owner's delegated review rule; it is not a human review.

Scope: replace render-time `isDemoMode()` checks in the partner workspace with the hydrated `demoMode` state, preventing a server/client markup mismatch on the wallet route. The existing top-up multipart change forwards the submitted fresh 2FA code.

- Integer-paise handling: unchanged; amount conversion continues through `Money.fromRupeesString`.
- Idempotency: unchanged; the existing top-up endpoint and idempotency behavior are untouched.
- Concurrency and transactions: unchanged; no ledger write or transaction code changed.
- Actor scoping: unchanged; partner wallet requests still use the existing actor-scoped API routes.
- Audit and rollback: unchanged; no audit schema or append-only record behavior changed. The UI-only state change is reversible by restoring the prior render checks.

Regression evidence: the wallet hydration regression and the full route/accessibility audit passed 9/9 against the isolated `crm-gated` stack after rebuilding the current web image.
