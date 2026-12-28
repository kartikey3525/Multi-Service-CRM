# Local operations runbook

This runbook covers the local, production-style Compose stack. It does not authorize
production deployment, secret access, volume deletion, or data repair.

## Start and verify

1. Copy `.env.example` to a local ignored env file and provide values through your
   shell or Compose `--env-file`; never paste values into Git or chat.
2. Start with `make up` (or the isolated `docker compose -p crm-gated ... up -d`).
3. Check `docker compose ps`, `curl -fsS http://localhost/api/health`, and the API
   logs. The health endpoint must report ready before using the web app.
4. Redis is for sessions/queues only; MongoDB is the system of record.

## Migrations

Run `make migrate` against the intended local stack, then inspect the migrator exit
status and API health. Migrations are forward-only and applied migrations must not be
edited. A failed migration is a stop-and-investigate event; do not delete volumes.

## Rollback

Stop traffic through the proxy, capture logs and the failing commit, and follow the
repository's reviewed rollback procedure. Do not run `git reset`, rewrite history,
drop collections, or delete named volumes. Database rollback requires an approved,
tested migration down path or restore drill; otherwise escalate to the owner.

## Secret rotation

Rotate the deployment secret values by the platform secret manager, restart the
affected services, and invalidate sessions where required. Variable names include
`MONGODB_URI`, `MONGODB_MIGRATE_URI`, `SESSION_SECRET`, and `ADMIN_BOOTSTRAP_PASSWORD`.
Never log, commit, or print their values. Verify health and login after rotation.

## Admin bootstrap

Provide `ADMIN_BOOTSTRAP_EMAIL` and `ADMIN_BOOTSTRAP_PASSWORD` only through the
ignored runtime environment. Bootstrap the first admin once, enroll 2FA, save recovery
codes in the approved password manager, and remove bootstrap capability according to
the deployment process. Do not use demo credentials in production.

## Support triage

Collect the request ID, timestamp, route, status and redacted structured logs. Check
`/api/health` and `/api/health/metrics`, then inspect worker/Redis health and Mongo
readiness. For money or ledger mismatches, stop writes and use the read-only wallet
reconciliation workflow; never edit ledger entries directly. Escalate with evidence.
