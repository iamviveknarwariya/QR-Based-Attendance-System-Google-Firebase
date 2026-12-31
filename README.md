# CampusFlow

CampusFlow is evolving from a single-institution QR attendance project into a multi-institution attendance platform for colleges, schools and coaching institutes.

## New SaaS foundation
- Public landing page: index.html
- Google sign-in and institution workspace: workspace.html
- Institution registration, owner membership and email-based invitations: platform.js
- SaaS styling: platform.css
- Firebase web app configuration: saas-config.js
- Institution-scoped Firestore rules: firestore.rules

## Setup
CampusFlow now points to the existing My First Project Firebase app. See SAAS_SETUP.md for current limitations and setup details. The legacy and CampusFlow data share the same Firebase project.

## Migration status
The original QR attendance implementation is retained in the legacy faculty/student/admin/report pages. Those pages still use the old single-institution collections. They are not multi-tenant yet. Migrate sessions, rosters, student profiles, attendance, reports, archives and audit events under institutions/{institutionId}/... before enabling QR attendance across multiple organisations.

This repository is a development project. Run Firebase Emulator security tests and a full functional test before public production launch.