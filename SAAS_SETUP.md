# CampusFlow setup

The workspace uses the My First Project web configuration in `saas-config.js`. The legacy attendance pages share the same Firebase project.

## Workspace options
Choose Personal for individual attendance or Organization for a team, coaching institute, school, college or other group. Workspace settings include the name, organization type, default attendance status, attendance day start and CSV filename.

## Limitations
The workspace currently records attendance manually. Legacy QR pages use the original data model and do not sync with the new workspaces. Invitations are recorded in Firestore and do not send email automatically. History and CSV export are limited to the latest 200 records.

Live Google sign-in and Firestore operations need to be tested against the configured Firebase project. Existing Firebase settings and data have not been changed by this update.
