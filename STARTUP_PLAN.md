# Product and SaaS foundation

## Current product (as implemented in the repository)
- Firebase Authentication and Cloud Firestore.
- Faculty/admin login and role checks.
- Faculty-created class sessions with rotating QR codes.
- Student Google sign-in and attendance submission.
- Optional classroom location-radius checks.
- Class reports, roster tools, audit/correction and backup workflows.
- Static web deployment instructions and a student-focused service worker.

## Important scope boundary
The current data model and institution settings are MITS-oriented. This is not yet a production multi-tenant SaaS. Do not onboard another institution by changing the institution name/domain in the shared settings document: that would mix institutional configuration and could expose records if the security model is not redesigned.

## Recommended product stages

### Stage 1 — pilot hardening
1. Get written permission from the institution before using real student data or presenting the product as an official MITS system.
2. Test login, class creation, QR rotation, duplicate submissions, class closure, offline queue, exports, faculty permissions and account removal.
3. Review every Firestore rule against the exact reads and writes performed by the client. Run Firebase Emulator Suite rule tests before publishing rule changes.
4. Add a documented incident/backup/restore procedure and a way to export and delete student data.
5. Use synthetic test accounts and records during development.

### Stage 2 — multi-institution architecture
1. Add a tenant identifier to every institution-owned document and subcollection.
2. Create an institution onboarding flow and a verified institution administrator role.
3. Enforce tenant membership in Firestore rules for every read, query, create, update and delete. Never rely on client-side filters alone.
4. Keep platform-owner privileges separate from institution administrators.
5. Add tenant-scoped configuration, student enrollment/verification, faculty membership and billing status.
6. Migrate existing MITS data with a reviewed, tested migration; do not retrofit tenant IDs directly in production without a backup and rollback plan.

### Stage 3 — commercial pilot
- Interview faculty, students and administrators at multiple institutions.
- Measure time to take attendance, successful scan rate, support burden and correction rate.
- Run a limited pilot with written scope, data ownership, retention, support and exit terms.
- Test willingness to pay before setting public prices.
- Offer a paid institution plan only after security, reliability and support workflows are proven.

## Commercial model to validate
Consider institution-level monthly pricing or per-active-student pricing. Quote pilots individually; do not publish a price until interviews establish what buyers value and what support costs.

## Privacy and security checklist
- Collect only fields needed for attendance.
- Explain why location is requested and provide an approved alternative for students who cannot share it.
- Define retention and deletion periods with the institution.
- Restrict exports and administrative actions; log corrections and role changes.
- Never put service-account credentials or private keys in frontend files.
- Treat Firebase web configuration as public client configuration; protect data with Authentication, restrictive Firestore rules, App Check where appropriate, and quota monitoring.
- Do not claim QR or GPS fully prevents proxy attendance. These are signals, not proof of physical presence.
- Do not use real student data in screenshots, demos or public issue reports.

## Deployment note
`platform.html` is a public product overview. It links to the existing faculty and student portals and does not change the existing app entry point. Review and test the page on the intended hosting provider before promoting it.
