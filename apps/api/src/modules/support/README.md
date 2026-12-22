# Support module

## Purpose

Partner tickets, assignments, and messages.

## Public functions

Defined by the module service and controller APIs documented in `docs/API.md`.

## Invariants

Ticket visibility follows partner scope and permissions; actions are audited.

## M9-01 partner ticket intake

The bounded API slice exposes partner `tickets.manage` create and
`tickets.read` list/detail routes for validated category, description and
optional order-link metadata. Repository reads use `scopeToActor`; responses
return a redacted ticket reference and no partner or storage internals. Admin
assignment/status/SLA, attachments, replies, notifications and the M9-02
notification centre remain later slices.

## Tests that protect this module

Ticket lifecycle, permissions, and notification behavior.
