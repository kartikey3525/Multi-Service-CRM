# Tools module

## Purpose

Partner invoice builder, lead pages, and income calculator.

## Public functions

Defined by the module service and controller APIs documented in `docs/API.md`.

## Invariants

Tools are partner-scoped; income estimates carry the configured disclaimer.

The M10-02 API slice exposes partner-scoped client and invoice history routes under
`/v1/partner/tools`. Invoice lines are validated as integer paise, GST is calculated
with the shared half-up per-line helper, and numbering is isolated by partner and
April–March financial year. PDF generation remains the browser print action until a
separately scoped PDF/storage implementation is approved.

## Tests that protect this module

Invoice totals, lead-page abuse controls, and estimate labeling.
