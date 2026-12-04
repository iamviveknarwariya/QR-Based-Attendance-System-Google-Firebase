/* =====================================================================
   MITS Attendance - core configuration and helpers (loaded on every page)
   Almost everything below can be changed from the Admin Panel, so this
   file normally never needs to be edited again.
   ===================================================================== */

const firebaseConfig = {
    apiKey: "AIzaSyAjeYnEOOuq3BeVfySZefzk07OEqEkWyls",
    authDomain: "project-c847af80-67fa-4570-a4a.firebaseapp.com",
    projectId: "project-c847af80-67fa-4570-a4a",
    storageBucket: "project-c847af80-67fa-4570-a4a.firebasestorage.app",
    messagingSenderId: "370960485878",
    appId: "1:370960485878:web:2d89d770d099f6e0098bd7"
};

/* Default settings. The Admin Panel stores overrides in Firestore (settings/app). */
const DEFAULTS = {
    institution: { name: "MITS", domain: "mitsgwl.ac.in" },
    lists: {
        branches: [
            "Computer Science and Engineering (CSE)",
            "Civil Engineering",
            "Mechanical Engineering",
            "Electrical Engineering",
            "Electronics Engineering",
            "Chemical Engineering"
        ],
        years: ["1st", "2nd", "3rd", "4th"],
        sections: ["A", "B"]
    },
    attendance: {
        qrRotateSec: 10,      // how often the QR code on the faculty screen changes
        codeValidSec: 120,    // how long a displayed QR code can still be used (covers slow or missing internet)
        locationCheck: true,
        radiusMeters: 200,
        maxClassHours: 12     // classes left open longer than this are closed automatically
    },
    export: {
        columns: ["Sr. No.", "Student Name", "Enrollment No.", "Attendance"],
        presentLabel: "Present",
        absentLabel: "Absent",
        separator: ",",
        digits: 3
    },
    storage: {
        limitMb: 1024,        // Firebase free plan storage
        triggerPercent: 75,   // start moving old classes to the Backup Section above this level
        targetPercent: 60,    // stop moving once usage drops below this level
        minKeepDays: 14,      // classes newer than this are never moved
        autoBackup: true,
        startDate: "2026-10-01",
        bytesPerRecord: 1500
    }
};

let SETTINGS = JSON.parse(JSON.stringify(DEFAULTS));

/* ---------- Firebase start-up ---------- */
let db = null;
let auth = null;
let configError = "";

if (typeof firebase === "undefined") {
    configError = "The Firebase library could not be loaded. Please check your internet connection.";
} else {
    try {
        firebase.initializeApp(firebaseConfig);
        db = firebase.firestore();
        /* Falls back to long-polling automatically on school/mobile networks that block streaming connections */
        try { db.settings({ experimentalAutoDetectLongPolling: true, merge: true }); } catch (e) { /* ignore */ }
        auth = firebase.auth();
    } catch (e) {
        configError = "Firebase could not be started: " + e.message;
    }
}

/* ---------- Visible error banner (so nothing fails silently) ---------- */
function showFatal(msg) {
    try {
        let b = document.getElementById("fatalBanner");
        if (!b) {
            b = document.createElement("div");
            b.id = "fatalBanner";
            b.className = "fatal";
            document.body.appendChild(b);
        }
        b.textContent = "Something went wrong: " + msg + "  (Open check.html for a system check.)";
    } catch (e) { /* ignore */ }
}
window.addEventListener("error", function (ev) {
    if (ev && ev.message && !/ResizeObserver/.test(ev.message)) showFatal(ev.message);
});
window.addEventListener("unhandledrejection", function (ev) {
    const r = ev.reason;
    showFatal(r && r.message ? r.message : String(r));
});

/* ---------- Basic helpers ---------- */
function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
}

function linkify(text) {
    return esc(text).replace(/(https?:\/\/[^\s]+)/g, '<a href="$1" target="_blank" rel="noopener">open link</a>');
}

function pad2(n) { return String(n).padStart(2, "0"); }

function fmtDate(d) { return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()); }

function dateOffset(days) {
    const d = new Date();
    d.setDate(d.getDate() - days);
    return fmtDate(d);
}

function todayStr() { return dateOffset(0); }

function nextDay(str) {
    const p = String(str).split("-");
    const d = new Date(+p[0], +p[1] - 1, +p[2] + 1);
    return fmtDate(d);
}

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/* "2026-10-23" -> "23 Oct 2026 (Fri)" */
function prettyDate(s) {
    const p = String(s || "").split("-");
    if (p.length !== 3) return s || "";
    const d = new Date(+p[0], +p[1] - 1, +p[2]);
    return +p[2] + " " + MONTH_NAMES[+p[1] - 1] + " " + p[0] + " (" + DAY_NAMES[d.getDay()] + ")";
}

function ms(ts) { return ts && ts.toMillis ? ts.toMillis() : 0; }
function timeStr(ts) { return ts && ts.toDate ? ts.toDate().toLocaleTimeString() : ""; }
function dateTimeStr(ts) { return ts && ts.toDate ? ts.toDate().toLocaleString() : ""; }

function randomNonce() {
    const arr = new Uint8Array(12);
    crypto.getRandomValues(arr);
    return Array.from(arr, function (b) { return b.toString(16).padStart(2, "0"); }).join("");
}

function withTimeout(promise, millis) {
    return Promise.race([
        promise,
        new Promise(function (_, reject) { setTimeout(function () { reject(new Error("TIMEOUT")); }, millis); })
    ]);
}

function safeName(s) { return String(s || "").replace(/[^A-Za-z0-9_-]/g, "_"); }

function normRoll(s) { return String(s || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "-"); }

function toInt(v, fallback) {
    const n = parseInt(v, 10);
    return isNaN(n) ? fallback : n;
}

function friendlyError(e) {
    const code = e && e.code ? e.code : "";
    const m = e && e.message ? e.message : String(e);
    if (m === "TIMEOUT") return "The connection is slow. Please try again.";
    if (code === "permission-denied")
        return "Permission denied. The latest Firestore rules may not be published yet (see check.html), or your account lacks access.";
    if (code === "unavailable") return "The server cannot be reached. Please check your internet connection.";
    if (code === "resource-exhausted") return "The free daily Firebase quota is used up. Please try again tomorrow or upgrade the plan.";
    return m;
}

function authErrorText(e) {
    const c = e && e.code ? e.code : "";
    if (c.includes("invalid-credential") || c.includes("wrong-password") || c.includes("user-not-found") || c.includes("invalid-email"))
        return "Incorrect email address or password.";
    if (c.includes("operation-not-allowed")) return "This sign-in method is not enabled in Firebase Authentication.";
    if (c.includes("too-many-requests")) return "Too many attempts. Please try again later.";
    if (c.includes("network")) return "Please check your internet connection.";
    if (c.includes("email-already-in-use")) return "This email address is already registered.";
    if (c.includes("weak-password")) return "The password must be at least 6 characters long.";
    return friendlyError(e);
}

/* ---------- Small on-screen message ---------- */
function toast(msg, isErr) {
    const t = document.createElement("div");
    t.className = "toast" + (isErr ? " err" : "");
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, isErr ? 6000 : 3000);
}

/* ---------- Settings (one document: settings/app) ---------- */
function applySettings(v) {
    Object.keys(DEFAULTS).forEach(function (k) {
        if (v && v[k] && typeof v[k] === "object") SETTINGS[k] = Object.assign({}, DEFAULTS[k], v[k]);
    });
}

/* The last known settings are applied immediately, so pages work even with no internet */
try { applySettings(JSON.parse(localStorage.getItem("mits_settings"))); } catch (e) { /* ignore */ }

async function loadSettings() {
    try {
        const d = await withTimeout(db.collection("settings").doc("app").get(), 4000);
        if (d.exists) {
            applySettings(d.data());
            try { localStorage.setItem("mits_settings", JSON.stringify(d.data())); } catch (e) { /* ignore */ }
        }
    } catch (e) { /* keep the last known or default settings */ }
    return SETTINGS;
}

async function saveSettingsSection(name, obj) {
    const payload = { updatedAt: firebase.firestore.FieldValue.serverTimestamp() };
    payload[name] = obj;
    await db.collection("settings").doc("app").set(payload, { merge: true });
    SETTINGS[name] = Object.assign({}, DEFAULTS[name], obj);
}

/* ---------- Storage statistics (used for the automatic Backup Section) ---------- */
async function getStats() {
    const d = await db.collection("stats").doc("usage").get();
    const v = d.exists ? d.data() : {};
    return {
        liveRecords: v.liveRecords || 0,
        compactClasses: v.compactClasses || 0,
        cursorDate: v.cursorDate || SETTINGS.storage.startDate
    };
}

async function adjustStats(delta) {
    try {
        const s = await getStats();
        const n = {
            liveRecords: Math.max(0, s.liveRecords + (delta.liveRecords || 0)),
            compactClasses: Math.max(0, s.compactClasses + (delta.compactClasses || 0)),
            cursorDate: delta.cursorDate || s.cursorDate
        };
        await db.collection("stats").doc("usage").set(Object.assign({}, n, {
            updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        }));
        return n;
    } catch (e) {
        return null;
    }
}

function estimateMb(stats) {
    const st = SETTINGS.storage;
    return (stats.liveRecords * st.bytesPerRecord + stats.compactClasses * 4000) / 1048576;
}

/* ---------- Faculty / Admin access check ---------- */
/* onReady(user, {name, isAdmin}) | onLoggedOut() | onDenied(user, error, reason) */
function watchTeacher(onReady, onLoggedOut, onDenied) {
    auth.onAuthStateChanged(async function (user) {
        if (!user || user.isAnonymous) { onLoggedOut(); return; }
        try {
            const a = await db.collection("admins").doc(user.uid).get();
            if (a.exists) {
                onReady(user, { name: a.data().name || user.email, isAdmin: true });
                return;
            }
            const t = await db.collection("teachers").doc(user.uid).get();
            if (t.exists && t.data().active !== false) {
                onReady(user, { name: t.data().name || user.email, isAdmin: false });
            } else if (t.exists) {
                onDenied(user, null, "disabled");
            } else {
                onDenied(user, null, "none");
            }
        } catch (e) {
            onDenied(user, e, "error");
        }
    });
}

function deniedText(reason) {
    if (reason === "disabled") return "Your access has been disabled. Please contact the administrator.";
    return "This account has not been approved for access. Please contact the administrator.";
}

/* ---------- Location helpers ---------- */
function getPosition() {
    return new Promise(function (resolve, reject) {
        if (!navigator.geolocation) { reject({ code: 0, message: "This browser does not support location services." }); return; }
        navigator.geolocation.getCurrentPosition(resolve, reject,
            { enableHighAccuracy: true, timeout: 12000, maximumAge: 5000 });
    });
}

function distanceMeters(lat1, lon1, lat2, lon2) {
    const R = 6371000;
    const rad = function (x) { return x * Math.PI / 180; };
    const dLat = rad(lat2 - lat1), dLon = rad(lon2 - lon1);
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.asin(Math.sqrt(a));
}

function locationErrorText(e) {
    if (e && e.code === 1) return "Location permission is blocked. Please allow location access for this site in your browser or phone settings.";
    if (e && e.code === 2) return "Your location could not be determined. Please turn on GPS and try again in an open area.";
    if (e && e.code === 3) return "Getting your location took too long. Please turn on GPS and try again.";
    return "Location error: " + (e && e.message ? e.message : e);
}
