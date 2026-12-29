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

## M7-02 customer detail slice

The bounded M7-02 slice adds synthetic/local partner-scoped customers,
businesses with validated GSTINs, and append-only notes. `CustomerRepository`
is the only API layer that imports these models; every read and write applies
`scopeToActor` to the partner hierarchy. Customer detail also reads only
orders carrying the optional `customerId`, ordered newest first. The forward
forward migrations `202612150036-crm-customers.js` and
`202612150037-crm-customer-order-link.js` are idempotent and create a unique
customer/GSTIN index plus the optional order link without deleting records on rollback. CSV import/export,
lead conversion, production customer data, and external integrations remain
out of scope for the original slice. The owner-authorized follow-up adds
`GET /v1/partner/customers/csv/export` and `POST /v1/partner/customers/csv/import`
using the existing customer fields, a 5,000-row cap, formula rejection,
duplicate-mobile reporting, partner scope, and immutable audit records.

## Public functions

Defined by the module service and controller APIs documented in `docs/API.md`.

## Invariants

CRM records are partner-scoped; lead conversion is idempotent; reminders fire once.

## Tests that protect this module

Customer scope, GSTIN validation/uniqueness, append-only notes, service
history ordering, import row errors, duplicate conversion, reminder delivery,
and staff access.

## M7-06 recurring-service follow-up offers

Completed orders with a linked customer can receive one partner-scoped synthetic
follow-up offer. The offer records a supplied monthly, quarterly, or annual
cadence and future due date; retries are idempotent on the source order. No
automatic order, payment, notification, tax, or production catalogue behavior
is introduced. `RecurringRepository` is the only model access boundary and
applies `scopeToActor` for every partner read and write. Migration
`202612160039-crm-recurring-offers.js` creates the unique source-order index.

## M7-07 dashboard widgets

`GET /v1/partner/dashboard/widgets` returns a scoped lead funnel and open
reminders due in the current server calendar week. It exposes counts and week
boundaries only; no customer PII, money, IDs, notifications, or writes are
included. `DashboardRepository` applies `scopeToActor` to both queries.

## M7-08 restricted staff permissions

Regression coverage verifies that staff without `leads.read` or
`customers.read` are rejected before model access, while permitted staff remain
limited to their actor `partnerPath`. No new role, permission, or data model is
introduced.

## M7-03 lead pipeline slice

The bounded lead slice exposes partner-scoped manual create/list, stage changes,
and append-only activities at `/v1/partner/leads`. `LeadRepository` applies
`scopeToActor` to every partner query and enforces the ordered stage graph;
terminal outcomes cannot be changed. List results are capped at 100 and may
filter by stage or normalized text search. Owner assignment, follow-ups,
conversion, CSV, notifications, and production integrations remain deferred.

## M7-04 conversion slice

The bounded conversion endpoint accepts only a partner-scoped `won` lead and
creates one customer linked by `sourceLeadId` in a Mongo transaction. A unique
sparse source-lead index makes retries and concurrent requests return the same
customer; no draft order or contact-field deduplication is performed.
