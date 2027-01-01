# TapRoll Studio preview

This branch replaces the landing page with a local-first attendance studio. Create sessions, add records, change statuses, filter reports, export CSV, or print to PDF.

Session QR links open a check-in receipt form. Share the resulting receipt with the host and import it into the matching session. Records are stored in the current browser only. There is no automatic cross-device sync or cloud persistence. QR rendering uses the qrcode-generator CDN and the link remains available if it cannot load.

The existing Firebase integration and legacy pages are unchanged. Review this preview before merging. A shared production workspace would require a separate backend integration and end-to-end validation.
