# Go-live checklist

This checklist is evidence-driven. **Do not deploy from this repository session.**
Record the commit, command, result and redacted evidence for every checked item.

## Owner approval

- [ ] Gate D approval and all required task reviews recorded.
- [ ] Owner approves the release candidate commit and production change window.
- [ ] M8-07 remains explicitly awaiting owner review and is not silently accepted.

## Environment

- [ ] Production Compose files, domains, TLS certificates and secret-manager entries reviewed.
- [ ] MongoDB writable primary and Redis session/queue roles verified in the intended environment.
- [ ] No demo users, sample prices, placeholder legal text or local-only volumes are promoted.

## Migrations and data

- [ ] Migration list and applied changelog match the release candidate.
- [ ] Seed inputs are owner-approved, idempotent and captured without secrets.
- [ ] Report, wallet and ledger reconciliation is clean; no immutable records were edited.

## Health and HTTPS

- [ ] `/api/health` is ready through the production proxy.
- [ ] HTTPS certificate, redirect, HSTS and secure cookie behavior are verified.
- [ ] Public site, partner login and admin 2FA smoke tests pass.

## Security and access

- [ ] Rate limits, headers, upload limits/scanning hook and dependency audit are evidenced.
- [ ] Atlas identities, authorization probes and IP allowlist are verified.
- [ ] Owner-run UAT has dispositions for all 20 scenarios.

## Backups and rollback

- [ ] Encrypted Mongo and storage backups exist in the approved destination.
- [ ] Restore drill is complete and independently recorded.
- [ ] Rollback commit, migration strategy and operator contacts are ready without deleting volumes.

## Observability

- [ ] Request IDs, metrics, uptime checks and failed-job/ledger-mismatch alerts reach the approved channel.
- [ ] Dashboards and log retention are verified for the release window.

## Deferred checks

- [ ] Atlas `crm_app`/`crm_migrator` provisioning and probes.
- [ ] Staging identity demo and restricted Atlas IP access list.
- [ ] Penetration test, owner UAT, production seed and cut-over approval.
