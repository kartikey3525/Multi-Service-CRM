# Crm module

## Purpose

Partner customers, leads, activities, and reminders.

## M7-01 foundation

The first backend slice defines partner-owned Lead, Activity, and Reminder
models and the forward migration `202612150035-crm-foundation.js`. Every
record carries `partnerId`; future repository reads and writes must apply
`scopeToActor`. Reminder `deliveryKey` is unique so later delivery work can
be idempotent. This slice adds no HTTP endpoints, UI, CSV import, conversion,
notification worker, or production data.

## Public functions

Defined by the module service and controller APIs documented in `docs/API.md`.

## Invariants

CRM records are partner-scoped; lead conversion is idempotent; reminders fire once.

## Tests that protect this module

Import row errors, duplicate conversion, reminder delivery, and staff access.
