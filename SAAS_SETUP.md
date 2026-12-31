# CampusFlow SaaS foundation

This branch adds a redesigned public landing page and an initial multi-institution workspace: Google authentication, institution creation, owner membership, role-aware access, faculty/student/admin invitations and institution settings.

## Required before testing
1. Create a NEW Firebase project for CampusFlow. Do not reuse the legacy MITS/single-institution project.
2. Add a web app and put its config in saas-config.js.
3. Enable Google in Firebase Authentication.
4. Add localhost and the production hostname to Firebase Authorized Domains.
5. Deploy the updated firestore.rules to the new project.
6. Enable App Check and test all rules with Firebase Emulator Suite.

## Important limitation
The existing QR attendance pages and data collections remain preserved, but they are still single-institution legacy code. They must be migrated under institutions/{institutionId}/... before the QR attendance feature can safely serve multiple institutions. Do not advertise the old QR pages as tenant-aware yet.

Invitations are stored in Firestore; this first version does not send email. The admin must share the invited email address, and the invitee must sign in with that exact Google account. Use a trusted Cloud Function for email delivery and privileged workflows in a later phase.

The Firebase web config is public by design. Security comes from Authentication, Firestore Rules and App Check, not hiding the config.