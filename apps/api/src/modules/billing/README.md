# Billing module

## Purpose

Plans, quotes, invoices, and payment records.

## Public functions

Defined by the module service and controller APIs documented in `docs/API.md`.

## Invariants

`plans`, `invoices`, `payments`, and `number_sequences` are defined by M3-01. Invoice lines are embedded in `invoices.lines`. All monetary values are validated as safe integer paise through the shared `Money` helper and Mongoose validators. Invoice reads and payment reads apply `scopeToActor`; the repository checks the specific permission before querying. Admin-wide reads use an explicit permission-checked bypass.

`InvoiceNumberService` uses the India Standard Time April-to-March financial year and formats numbers as `YYYY-YY/000001`. Sequence row initialization is idempotent. The increment uses `findOneAndUpdate` inside the same MongoDB transaction that inserts the issued invoice, so a failed invoice insert rolls the number back. The unique `(financialYear, number)` index is the final duplicate guard. Payments carry a denormalized `partnerId` so their repository reads can apply the same hierarchy scope.

The local development Mongo service uses MongoDB 8.3 to remain compatible with the preserved local data volume's FCV 8.3. MongoDB is the only database; Redis remains limited to sessions and queues.

## Tests that protect this module

`invoice-numbering.test.ts` checks FY boundaries. `invoice.repository.test.ts` checks permission denial and partner subtree filter construction. `invoice-numbering.integration.test.ts` issues invoices concurrently against a MongoDB replica set and verifies gapless unique numbers plus invoice/payment cross-partner isolation. That integration test needs `MONGODB_TEST_URI`; idempotent payment recording and credit notes belong to later M3 tasks.

M3-01 local acceptance passed 2026-11-27: migration `202611260010-plans-invoices-payments.js` was already applied; `make migrate-dev` completed; the parallel replica-set integration case passed with 30 unique consecutive invoice numbers and invoice/payment isolation. The broader API readiness integration was blocked by the unrelated restarting local storage service; see `docs/STATUS.md`.

M3-02 has not started because the roadmap lists only the aggregate B3 billing scope and the SPEC does not assign a specific feature slice or acceptance criteria to M3-02. See `docs/QUESTIONS.md`; wait for owner scope before implementation.
