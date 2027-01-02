# Partners module

## Purpose

Partner applications, hierarchy, profiles, and KYC.

## Current API

- Public: `GET /api/v1/public/territories`, `GET /api/v1/public/territories/availability`, `POST /api/v1/public/applications`, and `GET /api/v1/public/applications/verify-email`.
- Admin: `GET /api/v1/admin/applications`, `GET /api/v1/admin/applications/:id`, and POST actions `/:id/approve`, `/:id/reject`, `/:id/request-info`.
- Approval requires an active billing plan matching the requested tier and a reviewer-selected amount inside its configured band. It creates the pending-payment partner, account, partner-user link, materialized path, invite outbox item, draft plan invoice, and audit event in one MongoDB transaction. The existing issue/payment flow then assigns the invoice number, records off-platform payment, and activates the partner. Distributor and retailer approval requires an active parent at the immediately higher tier.
- KYC document upload/retrieval uses the private files module; see `../files/README.md`. The review queue renders authenticated API-view links.
- Admin partner list/detail and suspend/reactivate are available; suspension revokes sessions for linked partner users. PAN, GSTIN, address, bank account, and IFSC are encrypted at rest and update responses contain masked values only.
- M3-07 adds `PartnersRepository.activateAfterPlanPayment`: finance-authorized billing can atomically move the invoice-linked partner from `pending_payment` to `active`, set `activatedAt`, and write an audit event as part of the payment transaction. Active partners are treated idempotently; suspended, closed, or missing partners cause the payment transaction to roll back. It creates no wallet or plan-ID inventory.
- M10-04 adds `GET/POST/PATCH /api/v1/partner/team`. Team reads and mutations are partner-scoped through `PartnersRepository`; invitations create a partner-staff user, password-reset record, and pending email outbox item transactionally. Only the bounded staff permission subset is accepted, duplicate emails are rejected, disabled members are disabled at identity level, and owner memberships cannot be changed.

## Invariants

Partner hierarchy scopes partner queries through the materialized path; KYC files remain private; non-active partners cannot perform writes, except pending-payment KYC upload. Transaction/top-up routes do not exist yet and must enforce the same active-only invariant in M4/M5.

`PartnersRepository` is the API layer that imports and accesses the `PartnerModel`, `PartnerUserModel`, and `KycDocumentModel`. Methods accept an `Actor` and apply `scopeToActor`; administrator bypasses are named, permission-checked operations. The permission guard's initial membership lookup is constrained to the authenticated user ID, then it loads that partner and expands only the materialized subtree. Application-only collections (`applications`, `territories`) remain in the application workflow and are not partner-owned collections.

For M5-09, `PartnersRepository.listOrderQueueSummaries` is a named
admin-only `orders.read` lookup used by the admin order queue. It batches the
current page's partner IDs, applies `scopeToActor`, and selects only partner
code and business name; it does not return contact, KYC, owner-user, or bank
data.

## Tests that protect this module

`repository-scope.test.ts` rejects partner model imports outside repositories/model definitions and rejects unscoped repository queries. Mongo-backed `health.integration.test.ts` exercises repository subtree isolation, KYC document isolation, endpoint 403 behavior, and application approval creating one draft plan invoice atomically. M3-08 adds unit coverage for configured plan/tier/amount validation and review permission; its Mongo integration was not runnable in the current sandbox because Docker access was denied. M3-07's Mongo-backed `payment-recording.integration.test.ts` verifies the payment transaction activates only its linked pending partner, writes one activation audit, rejects a replay, and rolls back payment/invoice changes for a suspended partner.

`partner-team.test.ts` covers permission-subset deduplication and escalation rejection.
`m10-04-team-http.integration.test.ts` covers invite, duplicate, disable, disabled identity,
owner protection, audit and cross-partner isolation on disposable Mongo.
