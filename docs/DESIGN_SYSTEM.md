# Web design system

The Next.js demo uses a small, code-owned design system. `apps/web/src/app/globals.css` is the canonical runtime definition; this document describes its current values and usage without introducing a second token source.

## Brand and color

| Token                      | Current value         | Use                              |
| -------------------------- | --------------------- | -------------------------------- |
| `--ink`                    | `#14221f`             | Primary text and headings        |
| `--muted`                  | `#63716c`             | Supporting text                  |
| `--subtle`                 | `#65706b`             | Secondary metadata               |
| `--surface`                | `#f3f6f4`             | App canvas                       |
| `--surface-raised`         | `#ffffff`             | Cards and menus                  |
| `--surface-soft`           | `#eaf2ed`             | Hover and selected surfaces      |
| `--brand`                  | `#145a47`             | Brand actions and progress       |
| `--brand-strong`           | `#0b4435`             | Strong brand emphasis            |
| `--brand-soft`             | `#dcebe3`             | Soft brand highlights            |
| `--accent`                 | `#a96132`             | Keyboard focus and warm emphasis |
| `--line` / `--line-strong` | `#dce5df` / `#c5d2ca` | Dividers and borders             |
| `--success`                | `#176346`             | Success state                    |
| `--warning`                | `#9b6017`             | Attention state                  |
| `--danger`                 | `#a33731`             | Error state                      |

The base font stack is Inter with system sans-serif fallbacks. Use the existing `--shadow-sm` and `--shadow-card` for elevation, and `--radius-sm` (10px), `--radius-md` (16px), and `--radius-lg` (24px) for consistent corners.

## Shared components

`dashboard-primitives.tsx` supplies `DashboardMetrics`, `MetricCard`, and `DashboardSection` for partner/admin dashboards. Metrics may be linked only when the destination is the corresponding workflow. `DashboardMetrics` exposes a named region, busy state, and stable skeletons while its data loads.

Existing shared page patterns are `PageHeading`, `.card`, `.button`, `.text-button`, `.status-badge`, `.table-scroll`, `.empty-state`, `[role=status]`, and `[role=alert]`. Keep route-specific data logic in the workspace components, and use the shared styles/patterns for presentation.

## Layout and behavior

- Portal headers reserve separate rows for brand/actions and grouped portal navigation; menus open one at a time.
- Navigation triggers are real buttons with `aria-expanded`/`aria-controls`; the active menu alone is rendered. Wallet and top-up queue summaries use the existing `.partner-summary-grid` and `.card` patterns.
- Dashboard metric grids use five columns for admin and three for partner at wide desktop, then collapse at tablet/mobile breakpoints.
- Tables scroll inside `.table-scroll`, not across the page.
- Finance review uses a compact `.topup-filter`, a contained table, and an adjacent `.topup-detail-panel`. Keep amounts, bank reference, partner, private-proof metadata, decision note and history together before action. A live proof download goes through the authenticated, audited API route; never expose a public URL or storage key.
- Read-only finance tables use labeled filter forms and a named pagination region. The admin ledger keeps server filters and page count beside the table, provides retry and empty states, and exports only the currently displayed page. No live adjustment affordance appears on this read-only screen.
- Approval and decline are confirmed in a labelled `.confirmation-dialog` over `.dialog-backdrop`; approval copy states that it credits the wallet and appends an immutable entry. Decline requires a labelled reason. On small screens, stack the action buttons and keep detail labels above values.
- Manual adjustments show a pending request queue, reviewer separation, integer-paise INR amounts, and explicit approve/reject confirmations. Requests do not change balances; only a second finance admin's approval appends the compensating ledger entry. Rejection notes remain visible as decision context. Queue loading uses four table-shaped shimmer rows, reduced-motion disables the shimmer, and the empty state appears only after loading completes.
- Service pricing forms label integer-paise customer amounts, basis-point rates, opaque tax metadata, and effective dates separately. Saving creates a pending revision; approval is an explicit second action. Unapproved pricing and form versions use the existing inline status/error and gated-state patterns, never demo-price fallback.
- Partner order submission confirms draft creation and explicitly says nothing has been charged. Draft state remains visually distinct from a priced/paid order; the current slice has no wallet hold or payment state.
- Partner profile plan-ID status reuses `.card`, `.status-badge`, `.empty-state`, inline `role=status`/`role=alert`, and table-shaped loading skeleton patterns. Partner responses contain status and quota snapshot only; invoice, plan, partner, and entitlement IDs never appear in UI or response contracts. Public plan cards label the quota as a snapshot and explain the default-closed allocation policy without implying IDs were issued.
- Wallet reconciliation uses the existing finance card and contained table patterns. A new pass clears prior results and announces one loading state; the summary never implies a stale scan is current. Invalid top-up/adjustment references show the safe reason (`record is missing`, `record is not approved`, or `record belongs to a different wallet`), without exposing record payloads. Entry/alert cap results stay incomplete and point to manual follow-up.
- Top-up page summary counts are hidden behind labeled shimmer spans while the queue is loading. The summary region exposes `aria-busy` and a concise status announcement, then replaces skeletons with counts for the returned page.
- `:focus-visible` uses a 3px warm accent outline. Do not remove it.
- At 375, 768, 1280, and 1728px, pages should not overflow horizontally and navigation/actions must not overlap.
- Status always includes text or an icon/label in addition to color.

## Library audit

The current web package uses React, Next.js App Router, and authored CSS. Tailwind, shadcn/ui, React Hook Form, and TanStack Query are not installed; they are not needed for these shared dashboard primitives.
