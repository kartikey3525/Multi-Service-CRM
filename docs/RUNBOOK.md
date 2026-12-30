# Local operations runbook

This runbook covers the local, production-style Compose stack. It does not authorize
production deployment, secret access, volume deletion, or data repair.

## Start and verify

1. Copy `.env.example` to a local ignored env file and provide values through your
   shell or Compose `--env-file`; never paste values into Git or chat.
2. Start with `make up` (or the isolated `docker compose -p crm-gated ... up -d`).
3. Check `docker compose ps`, `curl -fsS http://localhost/api/health`, and the API

For disposable-Mongo integration tests, reuse the known local stack rather than creating a new Compose project:

```sh
make up-dev
docker compose --env-file .env.example -f docker-compose.yml -f docker-compose.dev.yml exec -T -e MONGODB_TEST_URI='mongodb://local_root:local-root-password-change@db:27017/crm_test?authSource=admin&replicaSet=rs0' api pnpm --filter @franchise-crm/api exec tsx --test test/m8-06-payout-http.integration.test.ts
```

logs. The health endpoint must report ready before using the web app. 4. Redis is for sessions/queues only; MongoDB is the system of record.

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

## Encrypted backup schedule

`ops/backup.schedule.json` defines the local daily 02:00 schedule and 14-day
retention policy. Run `node scripts/backup-schedule.cjs` to validate it. Store the
value of `BACKUP_ENCRYPTION_KEY` outside the repository—in the host/server secret
manager or an ignored runtime environment file—and provide it only to the backup
job. Never commit the key or put it in Compose files, logs, or chat. Off-server
copying and server scheduling remain owner-managed release actions.

## Support triage

Collect the request ID, timestamp, route, status and redacted structured logs. Check
`/api/health` and `/api/health/metrics`, then inspect worker/Redis health and Mongo
readiness. For money or ledger mismatches, stop writes and use the read-only wallet
reconciliation workflow; never edit ledger entries directly. Escalate with evidence.
