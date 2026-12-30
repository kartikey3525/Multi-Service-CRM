# Mock versus real API audit

Audited web request call sites (`apps/web/src/components`, `apps/web/src/lib/api-client.ts`) against API controllers/routes, not documentation.

| Screen / route                 | Source | Missing or evidence                                                                                                                                 |
| ------------------------------ | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Partner team `/partner/team`   | MOCK   | Web calls `/v1/partner/team`; no matching API controller exists. `partner-workspace.tsx:232,590-634`; mock-adapter:3375-3505.                       |
| Partner lead pages             | REAL   | `/v1/public/lead-pages/:slug` and `/leads` now implemented; test `m10-03-lead-pages-http.integration.test.ts`.                                      |
| Admin users `/admin/users`     | REAL   | `AdminUsersController`; `admin-users.tsx:44,81,105,120`.                                                                                            |
| Partner leads `/partner/leads` | REAL   | `LeadController`; `partner-workspace.tsx` API calls and CRM controller.                                                                             |
| Remaining portal screens       | MIXED  | `api-client.ts` delegates to mock adapter unless `VITE_API_MODE=http`; route-by-route evidence remains in the request call sites and mock branches. |
