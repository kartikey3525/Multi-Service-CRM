OWNER RULES
I am the owner. Permanent until revoked in writing:
1\. After I approve Gate D, do all unchecked ROADMAP tasks M10-01 to M10-05 in order without asking again. M8-09 to M9-06 stay authorized. One local commit per task, "\<TASK-ID\>: \<summary\>", citing this file. Record this authorization in docs/QUESTIONS.md once.
2\. Ledger, wallet, commission, payout, invoice numbering or GST changes: write docs/LEDGER_REVIEW\_\<TASK-ID\>.md as an agent review under owner delegation, stating it is not a human review. Cover integer paise, idempotency, concurrency, transactions, actor scoping, audit, rollback. Fix defects tests first.
3\. My pending reviews (M7-05 to M7-08 if listed, M8-07) stay "awaiting owner review". Never mark any review owner-accepted. They don't block.
4\. Per task: bounded scope and 3-6 testable criteria in QUESTIONS.md first, tests first, run relevant checks, update STATUS.md and PROGRESS.md, commit. If SPEC is unclear, take the safest reading, record it, continue.
5\. B10 needs real Mongo and browser checks. Unreachable means "not run", never passed.
6\. MongoDB is primary; Redis only for sessions and queues; actor-scoped repositories; integer-safe money; keep local data and named volumes.
7\. Before each task, verify Git, Compose, Mongo writable primary and gate status.
HARD STOPS: unapproved gate; deleting volumes, reading secrets, push, merge, rebase, reset, history rewrite or branch deletion; a failure you cannot fix (report details); after M10-05 (Phase C needs new authorization, including penetration test, restore drill, UAT, production seed and cut-over).

## Explicit Phase C authorization — 2026-12-28

I am the owner. I now authorize the remaining Phase C work in ROADMAP order:

- C1 security hardening, including rate limits, headers, upload limits/scanning hook,
  dependency audit, OWASP checks and commissioning/recording an independent penetration
  test. No finding may be silently accepted.
- C2 performance/index/load-test work and evidence against the documented targets.
- C3 encrypted database and storage backups, restore scripts and one recorded restore
  drill against an isolated non-production target. Do not delete volumes or overwrite
  an existing backup/restore target.
- C4 owner staging UAT of at least 20 scenarios, disposition of every finding, and
  production seed of owner-approved plans, services and settings only. No invented
  prices, legal text, credentials or customer data.
- C5 production Compose/domain/HTTPS smoke checks and cut-over, only after the prior
  evidence is recorded and the owner’s release decision is explicit. Complete the
  deferred Atlas identity, authorization-probe and IP-allowlist checks.

This authorization permits local implementation and staging/release verification in
the bounded scope above. It does not permit pushing, merging, deleting volumes,
reading or printing secrets, or claiming a check passed when it was not run. The
existing test-first, per-task commit, Mongo-primary, Redis-sessions/queues-only,
actor-scoped repository, integer-paise, delegated-review and pending-owner-review
rules remain in force. M8-07 remains awaiting owner review and must never be marked
owner-accepted by Codex.

REPORT (max 10 lines): commit, checks run with results, what remains. End with NEXT PROMPT of max 5 lines that points to docs/OWNER_AUTHORIZATION.md instead of copying it.
