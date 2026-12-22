# Notifications module

## Purpose

In-app notifications and email outbox delivery.

## Public functions

Defined by the module service and controller APIs documented in `docs/API.md`.

## Invariants

Email retries are bounded/backed off; messages contain no secrets or unnecessary personal data.
Finance rejection notices for wallet top-ups are queued transactionally with
the rejected status and audit record. The worker renders the reason and
integer-paise amount as plain text and does not expose proof-storage URLs.

## Tests that protect this module

Retry behavior, idempotent delivery, recipient scoping, and the wallet top-up
rejection email's integer-paise amount and single-line reason rendering.

## M9-02 bounded slice

The notification centre API lists partner-scoped notifications with a bounded
page and unread count, marks one or all read idempotently, and stores one
per-partner preference per notification type. `identity.me` is required;
repositories apply `scopeToActor`. Delivery workers and email sending remain
out of scope.
