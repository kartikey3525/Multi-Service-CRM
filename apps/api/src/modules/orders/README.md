# Orders module

## Purpose

Partner-owned customer orders, lifecycle, documents, and status links. M5-05
adds partner draft creation/listing, M5-06 adds scoped draft cancellation,
M5-07 adds partner draft detail, and M5-08 adds a read-only admin queue/detail
for those draft and cancelled records.
M5-09 adds a minimal partner business-name/code attribution to the admin queue;
M5-10 adds private status links and M5-11 keeps new bearer-token transport out
of URL paths and queries. M5-17 adds the assigned-processor query transition
with a due date and paused SLA timestamp.

## API

- `POST /v1/partner/orders/drafts` requires partner `orders.create`; it accepts
  an idempotency key, service ID, approved form version, customer details, and
  validated answers.
- `GET /v1/partner/orders?page=&pageSize=&status=` requires partner `orders.read`
  and returns a bounded page scoped to the actor's authorized partner hierarchy.
  Omit `status` for all orders, or use `draft`, `submitted`, or `cancelled`. Other values
  and repeated status parameters return 400. The status and partner criteria
  apply to both rows and total before pagination.
- `GET /v1/partner/orders/:orderId` requires partner `orders.read`; it returns
  the scoped order snapshot and chronological safe event history. It
  omits idempotency internals and actor IDs.
- `POST /v1/partner/orders/drafts/:orderId/cancel` requires partner
  `orders.create`; a scoped draft is cancelled with a required reason. Repeated
  cancellation is idempotent and does not add another event.
- `GET /v1/admin/orders?page=&pageSize=` requires admin `orders.read`; it
  returns a deterministic, bounded page of safe order summaries, including a
  minimal partner business name/code summary. The partner lookup is batched and
  delegated to `PartnersRepository`; email, mobile, address, KYC, banking, and
  owner-user data are omitted. The default page size is 25 and the maximum is 100. Until the lifecycle assigns a business order number, the admin screen
  uses the Mongo order ID as reference; draft totals remain `null`.
- `GET /v1/admin/orders/:orderId` requires admin `orders.read`; it returns the
  saved draft/cancelled snapshot and chronological safe event history. It does
  not include idempotency keys, request hashes, actor IDs, private keys, or
  payment/ledger data.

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
- Admin order and event queries are read-only and pass through `scopeToActor`;
  the explicit `admin` actor path is network-wide after the endpoint's
  `orders.read` guard. Partner list/detail reads remain restricted to the
  actor's authorized subtree.
- Admin queue partner attribution is read through `PartnersRepository` under
  `orders.read`, batched for the current page, and uses `scopeToActor` on the
  partner IDs. It returns only code and business name; missing partner rows
  produce a null summary rather than blocking the order list.
- API-mode `/admin/orders` uses the paged admin read API and a safe draft detail
  panel with loading, empty, retry/error, and back-navigation states. Demo
  mode keeps its seeded queue and existing legacy detail panel.
- M5-06 permits only the documented `draft` to `cancelled` transition. The order
  update and `draft_cancelled` reason/actor/time event share a transaction; the
  event remains append-only. Migration `202612010026-order-draft-cancellation.js`
  extends validators without changing applied migrations. Its downgrade refuses
  to narrow validators while cancelled rows or events exist.
- M5-10 lets a partner with `orders.create` issue or rotate a private customer
  status link for an owned draft/cancelled order. The 256-bit URL-safe token is
  returned only in the issuance response; Mongo stores its SHA-256 hash, a
  30-day expiry, and soft-revocation time. Rotation, link insertion, and the
  append-only `status_link_issued` event share a Mongo transaction. A unique
  partial index permits one active capability per order.
- `POST /v1/public/orders/status` accepts the bearer token in a JSON body and
  treats possession of a valid,
  unexpired, unrevoked token as a narrow read capability. The token-hash lookup
  in `OrdersRepository` is the explicit public authorization exception; after
  it resolves, order and event reads use `scopeToActor` with a capability actor
  whose partner path contains only the linked partner ID. The response is an
  allowlist of order reference, service name, current status, update time, and
  generic status events; it never returns customer data, form answers, partner
  identity, pricing, or internal actors. Invalid, expired, revoked, and unknown
  tokens share a not-found response. Public responses set `Cache-Control:
no-store`; the browser status page sets `no-referrer`. No email/SMS is sent.
- M5-11 creates customer links as `/status#<token>`. The fragment is not part
  of an HTTP request; the status page removes it from the address bar before
  redemption, clears the token input, and POSTs the token in the body. The
  legacy `/status/[token]` route is retired: it returns a generic not-found
  response without resolving or reflecting the bearer. Stored capability data
  is retained, and existing links must be reissued through the supported
  fragment flow.
- `POST /v1/partner/orders/:orderId/status-link/revoke` requires partner
  `orders.create` and looks up the order through the partner hierarchy.
  It returns `{ "status": "revoked" }` even when there is no link to revoke.
  An effective revocation writes an audit entry in the same Mongo transaction.
  The audit entry identifies the order and actor. Subsequent redemption of the
  revoked link returns 404. A later issuance creates a new capability.
- Draft cancellation has no wallet hold to release: M5-05 persists no hold,
  payment, invoice, customer, or total. It does not touch wallets or ledgers.
- Global service/pricing/form records belong to the CatalogueRepository and are
  not partner-owned. Order documents remain scoped to the partner Actor.

## Tests that protect this module

`apps/api/test/catalogue.integration.test.ts` applies the migrations to a
throwaway replica-set database and verifies approved configuration gates,
permission denial, form answer validation, idempotent creation, partner
isolation, append-only event creation, and transaction rollback on synthetic
create/cancel/status-link event-write failures. It also checks cancellation authorization,
not-found isolation, reason validation, retry/concurrent idempotency, safe
partner detail snapshots/event order, and no wallet/ledger side effects.
It also verifies admin queue/detail permission checks, bounded pagination,
allowlisted response fields, event history, and safe partner attribution
against real MongoDB.
`MONGODB_TEST_URI` must identify a test-only database.

The disposable real-Mongo order evidence also covers GST snapshots, commission
completion replay, and private-document partner isolation. The document test's
test service maps an out-of-scope order to Nest's 404 response so the HTTP
assertion exercises the real authorization boundary rather than a generic 500.

The API-mode partner order list/dashboard use `/v1/partner/orders`; draft
submission calls `/v1/partner/orders/drafts/:id/submit`. The admin queue uses
`assign`, `start`, `complete`, and private `documents` routes rather than the
removed legacy `/v1/orders/:id/status` path.

The partner-issued link and redacted public status slice is implemented by
M5-10 and M5-11. B6 and Gate C acceptance remain open. Remaining B6
acceptance—submitted/processing transitions, holds/releases/settlement,
conversion, SLA pause, customer linkage, and full release privacy review—belongs
to later roadmap tasks.

## M5-14 draft submission

`POST /v1/partner/orders/drafts/:orderId/submit` requires an active partner
with `orders.create` and an order owned by that partner. The scoped transaction
rechecks the exact approved form version and reserves the approved base price
excluding GST. It saves the approved price revision and an order hold, moves
the order to `submitted`, and appends one immutable event. Retries return the
stored amount. Submission does not post a ledger debit.

The route only accepts writes with `NODE_ENV=test` and a Mongo database name
starting with `crm_test_`. Live writes stay disabled while release and settlement
are unavailable. Migration `202612040028-order-holds.js` installs the validators
and hold indexes. Gate C remains open.

## M5-15 manual assignment

`POST /v1/admin/orders/:orderId/assign` accepts a `processorId` and a reason.
The network-wide admin operation requires `orders.process`. The processor must
be an active admin with that permission. Only a submitted order can transition
to assigned. The owner, SLA start time, and immutable event commit together.
A retry for the same processor returns the original assignment. Partner and
public views show the status without exposing the processor ID. Automatic
assignment and reassignment are outside this slice.

## M5-16 start work

`POST /v1/admin/orders/:orderId/start` requires admin `orders.process` and
ownership by the assigned processor. It moves an assigned order to
`in_process` and appends the immutable `order_started` event in one Mongo
transaction. Retries by that processor return the same state. The SLA clock
keeps the timestamp established at assignment.

## M5-17 processor query

`POST /v1/admin/orders/:orderId/query` requires admin `orders.process` and the
assigned processor must own the order. It accepts a trimmed reason and an ISO
due date, moves only `in_process` orders to `query`, records `queryAt`,
`queryDueAt`, `queryReason`, and `slaPausedAt`, and appends one immutable
`order_query` event in the same transaction. Retries by the assigned processor
return the existing query state without adding another event. Other processors
receive 404, invalid input receives 400, and invalid lifecycle transitions
receive 409. The transition does not change wallet, ledger, pricing, tax, or
form-approval behavior.

## M5-18 partner query reply/resume

`POST /api/v1/partner/orders/:orderId/resume` lets an authorized partner reply to
its own queried order. The repository scopes the lookup with `scopeToActor` and
requires `orders.create`; unauthenticated, read-only, and cross-partner callers
cannot resume another partner's order. A trimmed reply reason is required. The
transaction changes `query` to `in_process`, preserves `slaStartedAt` and
`queryDueAt`, records `slaResumedAt`, and appends one immutable `order_resumed`
event. Repeated retries are idempotent and event failures roll back the order
update. No wallet, ledger, payment, tax, pricing, or form-approval behavior is
included.

## M5-19 processor completion

`POST /v1/admin/orders/:orderId/complete` requires the assigned processor and a private completed output document. The runtime commission provider is injected through `ORDER_COMPLETION_COMMISSION`; it settles the persisted hold, credits a configured commission once, and remains within the caller's Mongo transaction. A missing provider still returns HTTP 503 before financial writes in isolated test modules. Existing completed orders retain the scoped replay path. The focused real-Mongo HTTP workflow covers authorization/isolation, private-document gating, persisted settlement with no active hold after success, invoice/commission idempotency, event/audit writes, and rollback. The focused wallet reconciliation workflow flags synthetic hold/ledger mismatches without repair and is recorded in QUESTIONS item 62.

M5-20 adds `POST /v1/admin/orders/:orderId/reject` for the assigned active
processor. The reviewed transition accepts `submitted`, `assigned`, or
`in_process` orders (submitted orders must already be assigned), strips control
characters before trimming and validating the reason, releases the persisted
integer-paise hold with order/partner/wallet conditional matching, and records
one immutable `order_hold_release` ledger entry and `order_rejected` event in a
single Mongo transaction. Replays return the original rejected result without
overwriting its reason; hold mismatches are flagged outside the aborted
transaction. Partner projections expose only the generic rejected status/event.
Gate C remains open.

## GST-inclusive order totals (local/test only)

Order submission snapshots the service's GST-exclusive taxable price and rate,
resolves supplier state from company GSTIN and recipient state from the partner
GSTIN or explicit address state, then reserves the GST-inclusive total. Intra-
state invoices store CGST/SGST; inter-state invoices store IGST. Missing or
invalid tax identity blocks submission; production submission remains disabled.

Private order documents use `POST /v1/partner/orders/drafts/:orderId/documents`
and `POST /v1/admin/orders/:orderId/documents` with a bounded private storage key,
content type and size. Reads use the corresponding `/documents` GET routes and
return metadata only; storage keys are never exposed as public URLs. Repository
queries remain partner-scoped and admin-permission guarded.
