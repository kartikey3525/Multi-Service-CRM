# Mock versus real screen audit

Audited `apps/web/src/app` page inventory and component request call sites against `apps/api/src` controllers. `api-client.ts` uses the mock adapter unless `VITE_API_MODE=http`.

## Complete page inventory

Public: `/`, `/apply`, `/apply/status`, `/apply/verify`, `/forgot-password`, `/income-calculator`, `/order-status`, `/p/[slug]`, `/plans`, `/privacy`, `/refunds`, `/reset-password`, `/services`, `/status`, `/status/[token]`, `/terms`.

Auth: `/login`, `/admin/login`, `/admin/forgot-password`, `/2fa/verify`, `/admin/2fa/setup`, `/admin/2fa/verify`, `/change-password`.

Partner: `/partner`, `/partner/commissions`, `/partner/customers`, `/partner/leads`, `/partner/learn`, `/partner/network`, `/partner/notices`, `/partner/orders`, `/partner/orders/new`, `/partner/orders/[id]`, `/partner/payouts`, `/partner/profile`, `/partner/services`, `/partner/support`, `/partner/team`, `/partner/tickets`, `/partner/tools/invoice`, `/partner/tools/lead-pages`, `/partner/wallet`.

Admin: `/admin`, `/admin/applications`, `/admin/audit`, `/admin/commissions`, `/admin/content`, `/admin/forms`, `/admin/ledger`, `/admin/orders`, `/admin/partners`, `/admin/payouts`, `/admin/plans`, `/admin/reports`, `/admin/roles`, `/admin/services`, `/admin/settings`, `/admin/tickets`, `/admin/users`, `/admin/wallet-requests`, `/admin/wallet/topups`.

## Action/source matrix

| Screens                                            | Actions                                           | Source | API evidence / missing                                                                                                           | Size |
| -------------------------------------------------- | ------------------------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------- | ---- |
| Login, password, 2FA                               | load, submit, verify, reset                       | REAL   | `/v1/auth/*` controllers exist; calls in auth components                                                                         | M    |
| Public catalogue/plans/services                    | load                                              | REAL   | `/v1/services`, `/v1/plans`, public controllers exist                                                                            | S    |
| Public application/status/order                    | load, create, upload, query                       | REAL   | public application/files/order controllers exist                                                                                 | L    |
| Public lead page `/p/[slug]`                       | load, create                                      | REAL   | `/v1/public/lead-pages/:slug[/leads]`; M10-03 test                                                                               | M    |
| Partner dashboard/orders/customers/leads/tickets   | load, create, submit, edit, cancel, export        | MIXED  | order list/dashboard and draft submission now use `/v1/partner/orders`; customer follow-up and document upload remain incomplete | L    |
| Partner wallet                                     | balance, statements, top-up with proof            | REAL   | `/v1/partner/wallet`, `/topups`, and new scoped `/ledger`; live filters/export and loading/empty/error states                    | M    |
| Partner commissions/payouts/profile                | load, create, edit, export                        | MIXED  | core endpoints exist; some mock response shapes/actions remain                                                                   | L    |
| Partner team/network/invites                       | load, create, edit, disable                       | MIXED  | `/v1/partner/team` is real and scoped; `/v1/partner/invites` and remaining team email delivery are separate slices               | M    |
| Partner learning/tools/lead-page builder           | load, create, edit, submit                        | MIXED  | learning/invoice partial; lead-page builder endpoints absent                                                                     | L    |
| Admin applications/partners/users/roles            | load, create, edit, disable, export               | REAL   | matching controllers and calls exist                                                                                             | L    |
| Admin orders/services/forms/plans/content/settings | load, assign, start, complete, attach, edit       | MIXED  | admin order actions now use `/v1/admin/orders`; service/forms/settings still contain separate mixed actions                      | L    |
| Admin wallet/ledger                                | load, top-up review, adjustments, filters, export | REAL   | `/v1/admin/wallet/*` and `/v1/admin/ledger`; live UI actions and states                                                          | M    |
| Admin payouts/commissions                          | load, approve, export, pay                        | MIXED  | batch/paid shapes still partly mock                                                                                              | L    |
| Admin audit/reports/tickets                        | load, edit, export                                | REAL   | matching controllers exist                                                                                                       | M    |

## DONE claims

The partner team screen is now real for team list/invite/status/permission actions; partner invites remain a separate real API path and email delivery is queued rather than browser-confirmed.

Priority missing: login (none), wallet (mixed actions), orders (mixed actions), payouts (mixed shapes), team (backend missing), then lead-page builder and remaining tool/workspace endpoints.
