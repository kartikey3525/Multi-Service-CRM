# C4 UAT checklist

Run these cases against the isolated, freshly seeded staging-equivalent stack. Record the actor, timestamp, request ID, result, and a redacted evidence link for each case. These are owner-run checks; no result is implied here.

1. Open the public home page and confirm navigation and console output are clean.
2. Open the services catalogue and confirm only active services are listed.
3. Open plans and confirm the approved disclaimer is visible.
4. Enter invalid calculator input and confirm validation is shown.
5. Open terms, privacy, and refunds and confirm approved or explicitly unpublished text.
6. Submit a partner application with missing required fields and confirm it is rejected.
7. Try an invalid email-verification token and confirm no account is verified.
8. Log in as a partner and confirm logout ends the session.
9. Log in as an admin and confirm the configured 2FA boundary is enforced.
10. Confirm a partner sees only its own customers, leads, team members, and invoices.
11. Submit a valid lead-page form and confirm one lead is created.
12. Submit a lead-page honeypot form and confirm no lead is created.
13. Create an invoice and confirm integer-paise line totals and GST totals reconcile.
14. Review an application as admin and confirm the audit record contains the change.
15. Compare dashboard totals with the seeded order totals and confirm they reconcile.
16. Export customer CSV and confirm fields are scoped to the current partner.
17. Import a CSV containing a duplicate phone and confirm it is skipped and reported.
18. Import a CSV containing a formula-like cell and confirm it is rejected and audited.
19. Request a wallet top-up and confirm fresh authentication and private proof handling.
20. Approve a finance request as an unauthorized actor and confirm maker-checker denial.
21. Confirm wallet ledger entries are append-only and balances use integer paise.
22. Create a support ticket and confirm the unread notification appears.
23. Open published partner content and confirm drafts remain hidden.
24. Change partner seat settings as admin and confirm active users plus pending invites are counted.
25. Run KYC reminder processing twice and confirm 30-day, 7-day, and expiry notices are not duplicated.
26. Reset partner 2FA as admin with a reason and confirm sessions are revoked, audit/notification records exist, and re-enrollment is required.
27. Check health and metrics endpoints and confirm worker and storage health.
28. Restore the approved encrypted test backup into a new database and confirm counts, ledger totals, wallet balances, and file checksums.
29. Check the main pages at 375px, 768px, and 1280px widths for usable layout.
30. Run the available accessibility checks and record all violations or a clean result.

Do not use production credentials, real customer data, demo prices, or placeholder legal text.
