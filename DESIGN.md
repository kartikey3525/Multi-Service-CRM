# Service Network UI design context

## Product feel

Service Network is a practical franchise operations workspace for Indian service businesses. The interface should feel calm, dependable, and easy to scan during daily work. Use the existing forest-green brand, soft neutral surfaces, and restrained warm accent already defined in `apps/web/src/app/globals.css`; that stylesheet is the runtime source of truth.

## Visual rules

- Use clear page titles, short supporting copy, and breadcrumbs in authenticated workspaces.
- Reserve large type for page titles and key numbers. Use compact uppercase labels only for eyebrow text and table headings.
- Prefer a clear page grid, aligned cards, and compact but comfortable rows over oversized empty cards.
- Use green for primary actions and positive states, amber for attention, and red for errors. Never rely on color alone for status.
- Make summary cards navigable only when they lead to the matching workflow. Show a visible keyboard focus ring and a subtle hover affordance.
- Keep portal navigation in a dedicated header row, with utility actions separate from menu triggers. Only one dropdown should remain open.
- Finance screens lead with available versus held paise and a concise review queue summary; totals stay formatted as INR and do not imply settled funds.
- Admin top-up review separates the filterable queue from a request detail panel. Show partner, amount, bank reference, proof metadata, status, and audit history before money-moving confirmation. Live proof downloads use the audited private API endpoint; never expose storage URLs or keys.
- Admin ledger browsing remains read-only in live mode: server-side search/type filters, stable bounded pages, and a page-only CSV export keep the immutable record easy to inspect without offering a live mutation.
- Finance adjustments use a separate maker-checker flow: the request is distinct from approval, each decision states the rupee amount and immutable-ledger effect, and a rejected request remains visible with its reason. Never imply that requesting an adjustment changed a balance.
- Service pricing and form publication use separate, visible approval steps. Unapproved or future-effective configuration should appear as a calm gated state with the next required action; never show an illustrative amount as approved or imply that a partner draft order was charged.
- Wallet reconciliation is read-only: show stored versus ledger-derived balances, non-zero unattributed holds, within-wallet duplicate references, and invalid top-up/adjustment references. Clear the previous result while another pass is running; mark capped results incomplete and tell finance what needs manual follow-up.
- Partner profile plan-purchase status uses the existing card, badge, and inline feedback patterns. Show only awaiting-payment or policy-required state plus the quota snapshot; never render invoice, plan, partner, or entitlement database IDs. A policy-required badge explains that issuance waits for an approved allocation policy.
- Public plan cards describe the configured ID quota as a snapshot and state that allocation is pending and no IDs are issued. Do not present the snapshot as a delivered entitlement.
- Reconciliation alerts explain whether the business record is missing, not approved, or attached to a different wallet. Keep these explanations and all queue loading states in the existing shared status/card/table patterns.

## Interaction and accessibility

- Keep loading, empty, success, and error feedback inside the page context. Errors include a retry action when retry is safe.
- Use semantic landmarks, named regions, visible form labels, button names, and `aria-current` for active navigation.
- Check narrow screens first. Cards stack before content becomes cramped; wide tables scroll within their own container.
- Use India locale and INR for displayed money. Store and calculate money as integer paise.

## Shared implementation

`apps/web/src/components/dashboard-primitives.tsx` owns shared dashboard metrics and section patterns. Extend established primitives before adding a one-off card or summary region. `docs/DESIGN_SYSTEM.md` documents the concrete tokens and component usage.
