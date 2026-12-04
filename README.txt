MITS Attendance - upload guide
==============================

1. Firebase Console -> Firestore Database -> Rules:
   delete everything, paste the full content of firestore.rules, press Publish.
   (The rules changed in this version, so publish them again.)

2. Create your administrator (one time, skip if you already did):
   Firestore -> Data -> Start collection "admins" -> Document ID = your User UID
   (Authentication -> Users) -> field "name" (string) = your name.

3. Upload every file in this folder to Netlify (drag the folder or the ZIP):
   index.html, student.html, reports.html, admin.html, check.html,
   config.js, tools.js, panels.js, admin.js, style.css, sw.js
   (sw.js must stay in the main folder, next to student.html.
    firestore.rules is only for the Firebase console, it is not a website file.)

4. Open the site. Log in with your admin email: you land on the Admin Panel.
   If anything does not work, open /check.html and read the first FAIL line.

5. Tell students to open the site once with internet and sign in
   (the Student Portal link on the login page, or any QR link).
   After that the student page opens and works even with no internet.

Everything else (faculty, branches, timings, QR validity, export format,
storage rules) is changed from the Admin Panel - no code changes are needed.
