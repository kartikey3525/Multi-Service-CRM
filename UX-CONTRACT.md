# UX contract

## Shell and page structure

- Public pages use `PublicShell`; authenticated partner/admin routes use `PortalShell` and the role-specific `PortalNavigation`.
- Each page has one primary heading. Authenticated pages use the shared breadcrumb pattern.
- Portal utility actions remain distinct from grouped navigation. Dropdowns are mutually exclusive and close on Escape or route selection.
- Navigation groups use explicit buttons and render only the active menu; finance screens distinguish available wallet funds from order holds and explain top-up review timing.

## Shared patterns

- Global visual tokens live in `apps/web/src/app/globals.css`; do not fork colors, spacing, radius, or focus styles in route files.
- Dashboard metrics and recent-activity sections use `apps/web/src/components/dashboard-primitives.tsx`.
- Lists use semantic tables with a contained horizontal scroll region. Summary links go to the workflow named by the card.
- Finance review tables expose a status filter and a separate detail panel. Money-moving actions open a labelled confirmation dialog that names the partner, amount, and ledger effect; rejection requires a visible reason field.
- Top-up detail shows partner, reference, payment date, private proof metadata, status, and audit history before approval. In live mode, finance retrieves attached proof only through the authenticated, audited API endpoint; never expose a public URL or storage key. Missing proofs have no download action, and retrieval errors remain inline. A replay must show the already-recorded result rather than invite a second credit.
- The admin ledger is a read-only live finance view: type and submitted search filters are server-applied, exact ObjectIds are not fuzzy-matched, pagination stays bounded, and CSV includes only the visible filtered page. Exclude actor and idempotency internals from the display/export. Keep demo wallet adjustments unavailable in live API mode.
- Live wallet adjustments are a distinct request/decision workflow. Request submission does not change a wallet. A different finance admin confirms approval; debit confirmation states the append-only ledger effect. Rejected or insufficient-balance requests remain visible and resolvable; rejection reason and final status stay in the queue. Never imply an automatic correction or silently mutate a balance.
- Catalogue pricing revisions are unapproved when saved and require a separate settings-manager approval; a saved service form is likewise not partner-orderable until its exact version is approved and effective pricing exists. The public catalogue and partner order screen explain this gate without falling back to demo or legacy prices.
- M5-05 partner submission creates an unpriced draft snapshot only. Confirm success with “Nothing has been charged”; do not suggest a wallet hold, payment, invoice, or customer record was created.
- Live wallet reconciliation is read-only. It compares stored and ledger-derived paise, identifies unattributed holds, within-wallet duplicate references, and top-up/adjustment references that are missing, unapproved, or tied to another wallet. Starting another pass clears stale results; capped wallets remain visibly incomplete with manual-follow-up guidance. Alert explanations must not expose private business-record fields.
- Partner profile plan-ID status is informational and default-closed: show payment state and the safe quota snapshot, never database identifiers or issued IDs. Loading, empty, retryable error, awaiting-payment, and policy-required states stay inside one labeled card.
- Public plan cards must distinguish a configured `idQuota` snapshot from actual ID issuance. Keep the explanation explicit that allocation policy is pending and no IDs are issued; never imply a cadence or entitlement.
- Top-up summary metrics represent the currently displayed server page; during a page change, show labeled skeletons and an `aria-busy` region until fresh rows arrive rather than retaining prior-page counts.
- Every asynchronous screen exposes loading, empty, success, and error states appropriate to its actions. Retry appears only when the operation is safe to repeat.

## Data and language

- User-facing text is stored in `apps/web/src/messages/en.json`.
- Display money in INR with `en-IN` formatting; calculations and API money values remain integer paise.
- Partner views must reflect the actor's authorized subtree. Demo screens and mock data must be labelled as demo when that distinction affects user decisions.

## Accessibility and responsive behavior

- Use semantic landmarks, headings in order, explicit form labels, accessible names for controls, `aria-current` for active links, and live status/error announcements.
- Keyboard focus is always visible; dropdowns support keyboard operation and Escape.
- Supported verification widths are 375, 768, 1280, and 1728 CSS pixels. Prevent page-level horizontal overflow; contain wide tables locally.
- Target WCAG 2.2 AA contrast and interaction patterns. A route sweep is not a substitute for a full assistive-technology audit.

## Ownership map

| Concern                          | Owner                                              |
| -------------------------------- | -------------------------------------------------- |
| Brand and authenticated shell    | `apps/web/src/components/app-shell.tsx`            |
| Partner/admin menus              | `apps/web/src/components/portal-navigation.tsx`    |
| CSS tokens and responsive styles | `apps/web/src/app/globals.css`                     |
| Dashboard summary primitives     | `apps/web/src/components/dashboard-primitives.tsx` |
| English UI strings               | `apps/web/src/messages/en.json`                    |
