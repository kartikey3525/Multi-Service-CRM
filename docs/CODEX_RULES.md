# Working rules

## Required reading

Read only `docs/CODEX_RULES.md`, `docs/ROADMAP.md`, `docs/STATUS.md`, the SPEC section for the task, and `docs/QUESTIONS.md`. Read archived docs only when the task explicitly asks.

- Priority: Phase A frontend on demo data, then Phase B backend one feature at a time, then Phase C release work. Never skip a task or gate in `docs/ROADMAP.md`.
- Report what was actually run and what was not, including Docker, server, browser, Playwright, Mongo, responsive and accessibility checks. Mark missing evidence unverified.
- Write tests first for implementation tasks. One task per commit; use the new task ID in the commit message.
- Never force-push, rewrite history, delete branches, merge to `main`, or push without owner approval.
- Preserve unrelated working-tree changes and local data. Never read or commit secrets.
- Every report ends with a `NEXT PROMPT` section containing a complete, self-contained prompt for the next unchecked task. It names the task ID, docs to read, preconditions and these rules in short form; the prompt itself ends by requiring the same `NEXT PROMPT` section.
- MongoDB is primary; Redis is limited to sessions/queues. Repository access is scoped to actor hierarchy. Money uses integer paise. Ledger and commission code require owner line-by-line review.

## Stop review and next prompt

At every stop, review the work before reporting:

- Compare each requested task with code, tests and git history; mark it DONE, PARTIAL or NOT DONE.
- Never call a check passed unless it actually ran. List unrun, timed-out and mock-only checks.
- Confirm no test or assertion was skipped, removed or weakened.
- Confirm `git status` is clean and no secrets are committed.
- Flag every requested task missing from the report.

Reports are at most 10 lines and state results, commits, test counts and owner actions.
Each report includes one copy-paste `NEXT PROMPT` code block containing the current
HEAD, required docs, numbered failed/PARTIAL/NOT DONE tasks before next roadmap items,
the evidence required for completion, explicit decision blanks, and the limits of no
push/deploy, no weakened tests, no invented values, and no gate or M8-07 approval.
The next prompt is based on this review, does not repeat finished work, and requires
this stop-review section to be followed again.
