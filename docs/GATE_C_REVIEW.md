# Gate C review packet — B6 orders

Status: **Gate C approved by owner on 2026-12-08; open evidence items remain**.

Repository: `/Users/admin/Documents/ChatGPT/Multi-Service-CRM`  
Branch: `main`  
Evidence baseline: `ec3f0df`  
Remote: `https://github.com/kartikey3525/Multi-Service-CRM.git`

This packet reconciles the B6 evidence. Gate C is owner-approved; the open evidence items below are not being represented as passed, and M6 remains intentionally unstarted.

## Lifecycle evidence

| Edge                                       | Evidence                                                                                                                                                                            | Disposition                                                                                  |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `draft → submitted`                        | M5-14 isolated Mongo suite, 18/18; exact approved form/pricing, integer-paise `basePricePaise`, atomic hold/event, rollback and concurrency                                         | Focused evidence passed; live ordering remains default-closed                                |
| `submitted → assigned`                     | M5-15 catalogue Mongo suite, 16/16; processor eligibility, permission/isolation, rollback and replay                                                                                | Focused evidence passed                                                                      |
| `assigned → in_process`                    | M5-16 catalogue Mongo suite, 16/16; assigned processor, SLA preservation, rollback and replay                                                                                       | Focused evidence passed                                                                      |
| `in_process → query`                       | M5-17 contract and tests; reason/due date, paused SLA, immutable event and retries                                                                                                  | Focused evidence recorded; deployed HTTP run still required                                  |
| `query → in_process`                       | M5-18 contract and tests; partner scope, resumed SLA, immutable event and retries                                                                                                   | Focused evidence recorded; deployed HTTP run still required                                  |
| `in_process → completed`                   | M5-19 completion assertions in the 16/16 catalogue workflow; private document, persisted hold settlement, invoice, commission, event, rollback and concurrency                      | Focused isolated-Mongo evidence passed under recorded review; Gate C approval still separate |
| `submitted/assigned/in_process → rejected` | M5-20 assertions in the 16/16 catalogue workflow; assigned processor, reason normalization, conditional persisted-hold release, immutable release event/ledger, replay and rollback | Owner-authorized focused evidence passed; Gate C approval still separate                     |

## Cross-cutting evidence

- `wallet-reconciliation.integration.test.ts`: 1/1 against a disposable no-volume replica set; mismatch alerts are deduplicated and do not repair money records.
- Partner-owned reads and writes use repositories with `scopeToActor`; global catalogue configuration is the documented exception.
- Money remains integer paise. Redis is limited to sessions and queues.
- Private output documents and status-link responses are redacted; private keys and PII are not returned.
- Earlier runner failures were harness/setup defects and are superseded by the passing cache-excluded Linux-native run. The catalogue harness fix is provider-only (`WalletReconciliationRepository`) and is committed in `0ffde9b`.

## Legacy status-link privacy disposition

New links use a fragment and POST redemption, so bearer values are absent from request URLs. The legacy `/status/[token]` path is retired by the web route and now returns the framework's generic not-found response without resolving or reflecting the token. The supported `/status#<token>` flow remains available. The repository's API logger records only `request.path` for API requests, and the Caddyfile has no access-log directive; the retired web route performs no token lookup or application logging. No evidence in the repository documents legacy links issued to real users, and stored capability data is retained.

### Owner decision (2026-12-08)

> Retire legacy /status/[token] links. They must return a generic not-found response without revealing whether a token existed. Application and proxy logs under this repository's control must not record the token. Do not delete stored data. I authorize this bounded code change and running the remaining documented Gate C checks now. I have NOT yet accepted or rejected Gate C.

This decision authorizes only the bounded route retirement and remaining checks. Gate C remains pending.

### Owner Gate C decision (2026-12-08)

> I have reviewed the B6 evidence and remaining gaps in docs/GATE_C_REVIEW.md. I APPROVE Gate C. Record this, listing every unpassed or unrun check as an open item, not as passed. I do not authorize starting M6 yet.

This is explicit owner approval of Gate C only. It does not convert any unrun or failed check into a pass and does not authorize M6 work.

## Checks and gaps

- Docker: project services observed healthy; Mongo Express has no health check.
- Mongo: writable `rs0` primary observed; focused isolated workflows passed as listed above.
- API typecheck and `git diff --check`: passed in the latest focused follow-up.
- Full deployed HTTP lifecycle smoke: **OPEN — not run**.
- Browser/Playwright/responsive: focused status-link Playwright passed 2/2, including legacy 404/non-reflection and supported fragment/POST privacy; route/responsive smoke passed 4/4 at 375, 768, 1280, and 1728 px. **OPEN — complete deployed Gate C sweep not run after B6 completion.**
- Accessibility: automated landmark/name assertions exist; **OPEN — no manual or comprehensive assistive-technology audit was run.**

## Open items and owner actions

1. The full deployed HTTP lifecycle smoke remains unrun.
2. A complete deployed browser/Playwright sweep remains unrun; the focused status-link and route/responsive checks above are narrower evidence.
3. No manual or comprehensive accessibility audit was run.
4. M6 remains intentionally unstarted; no M6 work is authorized by this record.
