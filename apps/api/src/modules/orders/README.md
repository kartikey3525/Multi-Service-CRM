# Orders module

## Purpose

Partner-owned customer orders, lifecycle, documents, and status links. M5-05
adds partner draft creation/listing and M5-06 adds scoped draft cancellation.

## API

- `POST /v1/partner/orders/drafts` requires partner `orders.create`; it accepts
  an idempotency key, service ID, approved form version, customer details, and
  validated answers.
- `GET /v1/partner/orders?page=&pageSize=` requires partner `orders.read` and
  returns a bounded page scoped to the actor's authorized partner hierarchy.
- `GET /v1/partner/orders/:orderId` requires partner `orders.read`; it returns
  the scoped draft/cancelled snapshot and chronological safe event history. It
  omits idempotency internals and actor IDs.
- `POST /v1/partner/orders/drafts/:orderId/cancel` requires partner
  `orders.create`; a scoped draft is cancelled with a required reason. Repeated
  cancellation is idempotent and does not add another event.

## Data access and invariants

- Controller -> service -> `OrdersRepository` is the only route to `orders` and
  `order_events`. The repository derives `partnerId` from the authenticated
  Actor and uses `scopeToActor` for idempotency, list, detail, and event-history
  reads; client-supplied ownership is never trusted.
- `order_events` is append-only and stored in `crm_immutable`; its migration
  creates only validators and indexes. Order and event inserts share a Mongo
  transaction.
- Drafts snapshot the service and approved form version/answers, retain the
  pricing revision, and use `totalPaise: null`. No wallet hold, payment, invoice,
  tax calculation, or customer record is created by this slice.
- Partner/key replay returns the original draft; reusing the key with different
  request content returns `IDEMPOTENCY_KEY_REUSED`.
- M5-06 permits only the documented `draft` to `cancelled` transition. The order
  update and `draft_cancelled` reason/actor/time event share a transaction; the
  event remains append-only. Migration `202612010026-order-draft-cancellation.js`
  extends validators without changing applied migrations. Its downgrade refuses
  to narrow validators while cancelled rows or events exist.
- Draft cancellation has no wallet hold to release: M5-05 persists no hold,
  payment, invoice, customer, or total. It does not touch wallets or ledgers.
- Global service/pricing/form records belong to the CatalogueRepository and are
  not partner-owned. Order documents remain scoped to the partner Actor.

## Tests that protect this module

`apps/api/test/catalogue.integration.test.ts` applies the migrations to a
throwaway replica-set database and verifies approved configuration gates,
permission denial, form answer validation, idempotent creation, partner
isolation, append-only event creation, and transaction rollback on synthetic
create/cancel event-write failures. It also checks cancellation authorization,
not-found isolation, reason validation, retry/concurrent idempotency, safe
partner detail snapshots/event order, and no wallet/ledger side effects.
`MONGODB_TEST_URI` must identify a test-only database.

Remaining B6 acceptance—status transitions, holds/releases/settlement,
conversion, SLA pause, customer linkage, and status-link privacy—belongs to
later roadmap tasks and is not claimed complete here.
