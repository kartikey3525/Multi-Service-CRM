# C1 OWASP security checklist

This is an evidence checklist, not a penetration-test result. No finding is accepted
by this document.

## Authentication and authorization

- [x] Session cookies, CSRF and rate-limit services are present in the API identity module.
- [x] Route handlers are covered by the permission-decorator static test.
- [x] Focused security/permission tests passed (4/4); the API unit suite passed
      133 with 12 Mongo-only tests skipped because no test Mongo URI was available.
- [x] API production and test typechecks passed locally.
- [x] API production build passed locally (`pnpm --filter @franchise-crm/api build`).
- [x] Root `pnpm typecheck` passed across API, shared and web packages.
- [x] Shared package tests passed 37/37.
- [ ] Root `pnpm test` was started but did not complete in the local command
      window after reaching web tests; no full-suite pass is claimed.
- [ ] Isolated web tests were started but did not complete locally; no web-suite
      pass is claimed.
- [x] The web test file completed 41/41 in 124.9s with a 300s watchdog; the
      earlier timeout was insufficient and no test was changed.
- [ ] Staging identity demo and Atlas authorization probes remain unrun.

## Headers and transport

- [x] API sets `nosniff`, frame denial, strict referrer and permissions headers.
- [x] Rebuilt isolated API image and verified all four headers through the local
      proxy (`/api/health`, HTTP 200).
- [ ] Production TLS, HSTS, CSP and proxy configuration remain unverified.
- [ ] Local HTTPS handshake failed (curl exit 35); no production TLS result is claimed.

## Uploads

- [x] Multipart limits cap files at 10 MiB and one file per request.
- [x] MIME allowlist and PDF/JPEG/PNG magic signatures are checked before private storage.
- [ ] Malware scanning hook and staging object-store verification remain unrun.
- [ ] No local scanner binary (`clamscan`, `trivy`, ZAP or nuclei) is available.

## Data and logging

- [x] Structured logs use request IDs and omit request bodies/secrets.
- [x] MongoDB is the system of record; Redis is limited to sessions and queues.
- [x] Owner-run `pnpm audit --prod` reported one moderate MongoDB driver advisory
      (GHSA-c5cf-gf4q-92vj) and no high or critical findings. The locked Mongoose
      range does not support a safe 7.9 override; no OIDC auth is used.
- [ ] External alert delivery remains unrun.

## External penetration test

- [ ] Commission an independent penetration test and record every finding and disposition.
