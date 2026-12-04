/* =====================================================================
   tools.js - data logic shared by the faculty reports page and the
   admin panel (queries, exports, backups, automatic backup).
   Load after config.js and the XLSX library.
   ===================================================================== */

/* ---------- Class helpers ---------- */
function classLabel(s) { return s.branch + " | " + s.year + " Year | Sec " + s.section; }

function statusText(s) { return s.archived ? "In Backup" : (s.active ? "Live" : "Ended"); }

function statusBadge(s) {
    const cls = s.archived ? "b-back" : (s.active ? "b-live" : "b-done");
    return '<span class="badge ' + cls + '">' + statusText(s) + '</span>';
}

function fileBase(s) {
    return s.date + "_" + safeName(s.branch) + "_" + s.year + "_" + s.section + "_" + safeName(s.subject);
}

function rosterKey(branch, year, section) {
    return String(branch).replace(/[^A-Za-z0-9]+/g, "_") + "__" + year + "__" + section;
}

/* ---------- Session queries ---------- */
let indexFallback = false;

function docsToList(snap) {
    return snap.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); });
}

/* Faculty: own classes in a date range (works with or without the composite index) */
async function querySessions(uid, from, to) {
    indexFallback = false;
    const base = db.collection("sessions").where("teacherId", "==", uid);
    let q = base;
    if (from) q = q.where("date", ">=", from);
    if (to) q = q.where("date", "<=", to);
    try {
        return docsToList(await q.get());
    } catch (e) {
        if (e.code !== "failed-precondition") throw e;
        indexFallback = true;
        return docsToList(await base.get()).filter(function (s) {
            return (!from || s.date >= from) && (!to || s.date <= to);
        });
    }
}

/* Admin: every class in a date range */
async function queryAllSessions(from, to) {
    let q = db.collection("sessions");
    if (from) q = q.where("date", ">=", from);
    if (to) q = q.where("date", "<=", to);
    return docsToList(await q.get());
}

/* Sets s._count for every class. Ended classes use the stored count and
   the count is stored the first time it is missing. */
async function attachCounts(list) {
    const todo = list.filter(function (s) {
        return !s.archived && (s.active || typeof s.presentCount !== "number");
    });
    await Promise.all(todo.map(async function (s) {
        try {
            const snap = await db.collection("sessions").doc(s.id).collection("attendance").get();
            s._count = snap.size;
            if (!s.active) {
                try {
                    await db.collection("sessions").doc(s.id).update({ presentCount: snap.size });
                    s.presentCount = snap.size;
                } catch (e) { /* not critical */ }
            }
        } catch (e) { s._count = 0; }
    }));
    list.forEach(function (s) {
        if (s._count === undefined) s._count = s.presentCount || 0;
    });
}

function countOf(s) { return s.archived ? (s.presentCount || 0) : (s._count || 0); }

/* ---------- Records of one class ---------- */
async function recordsForSession(s) {
    if (s.archived) {
        const d = await db.collection("archives").doc(s.id).get();
        if (!d.exists) return [];
        let arr = [];
        try { arr = JSON.parse(d.data().data); } catch (e) { arr = []; }
        return arr.map(function (a) {
            return {
                roll: a[0], name: a[1],
                time: firebase.firestore.Timestamp.fromMillis(a[2] || 0),
                dist: a[3] == null ? null : a[3]
            };
        }).sort(function (a, b) { return ms(a.time) - ms(b.time); });
    }
    const snap = await db.collection("sessions").doc(s.id).collection("attendance").get();
    return snap.docs.map(function (d) { return d.data(); })
        .sort(function (a, b) { return ms(a.time) - ms(b.time); });
}

async function getRoster(s) {
    try {
        const d = await db.collection("rosters").doc(rosterKey(s.branch, s.year, s.section)).get();
        return d.exists && Array.isArray(d.data().students) ? d.data().students : null;
    } catch (e) { return null; }
}

/* People list: present students plus (when a roster exists) absent students */
function buildPeople(records, roster) {
    const present = {};
    records.forEach(function (r) { present[String(r.roll).toUpperCase()] = r; });
    const list = [];
    if (roster && roster.length) {
        const seen = {};
        roster.forEach(function (st) {
            const k = String(st.roll).toUpperCase();
            if (seen[k]) return;
            seen[k] = true;
            const rec = present[k] || null;
            list.push({ roll: k, name: rec ? rec.name : st.name, p: !!rec, rec: rec });
        });
        Object.keys(present).forEach(function (k) {
            if (!seen[k]) list.push({ roll: k, name: present[k].name, p: true, rec: present[k] });
        });
    } else {
        records.forEach(function (r) {
            list.push({ roll: String(r.roll).toUpperCase(), name: r.name, p: true, rec: r });
        });
    }
    list.sort(function (a, b) { return a.roll < b.roll ? -1 : a.roll > b.roll ? 1 : 0; });
    return list;
}

function exportColumns() {
    const c = SETTINGS.export.columns;
    return Array.isArray(c) && c.length === 4 ? c : DEFAULTS.export.columns;
}

/* Simple list: Sr. No., Name, Enrollment No., Attendance */
function simpleRows(people) {
    const x = SETTINGS.export;
    const rows = [exportColumns().slice()];
    people.forEach(function (p, i) {
        rows.push([i + 1, p.name, p.roll, p.p ? x.presentLabel : x.absentLabel]);
    });
    return rows;
}

function detailedRows(s, people) {
    const rows = [["Date", "Branch", "Year", "Section", "Subject", "Faculty", "Enrollment No.", "Student Name", "Status", "Time", "Distance (m)"]];
    people.forEach(function (p) {
        rows.push([
            prettyDate(s.date), s.branch, s.year, s.section, s.subject, s.teacherName || "",
            p.roll, p.name, p.p ? "Present" : "Absent",
            p.rec ? timeStr(p.rec.time) : "", p.rec && p.rec.dist != null ? p.rec.dist : ""
        ]);
    });
    return rows;
}

/* Last n digits of the absent students' enrollment numbers, joined by the separator */
function absentDigits(people, n) {
    const all = people.map(function (p) { return p.roll.slice(-n); });
    const count = {};
    all.forEach(function (d) { count[d] = (count[d] || 0) + 1; });
    const absent = people.filter(function (p) { return !p.p; });
    const digits = absent.map(function (p) { return p.roll.slice(-n); });
    const clashes = digits.filter(function (d) { return count[d] > 1; }).length;
    return { text: digits.join(SETTINGS.export.separator), count: absent.length, clashes: clashes };
}

/* ---------- Files ---------- */
function toCsv(rows) {
    return rows.map(function (r) {
        return r.map(function (v) {
            let s = String(v == null ? "" : v);
            if (/^[=+@\t\r]/.test(s)) s = "'" + s;      // stops spreadsheet formula injection
            return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
        }).join(",");
    }).join("\r\n");
}

function downloadText(text, fname, mime) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: mime + ";charset=utf-8" }));
    a.download = fname;
    document.body.appendChild(a);
    a.click();
    a.remove();
}

function downloadWorkbook(wb, fname) {
    if (typeof XLSX === "undefined") throw new Error("The Excel library could not be loaded. Please check your internet connection.");
    XLSX.writeFile(wb, fname);
}

/* fmt: "xlsx" or "csv" (fname has no extension) */
function downloadRows(rows, fmt, fname, widths) {
    if (fmt === "csv") { downloadText(toCsv(rows), fname + ".csv", "text/csv"); return; }
    if (typeof XLSX === "undefined") throw new Error("The Excel library could not be loaded. Please check your internet connection.");
    const ws = XLSX.utils.aoa_to_sheet(rows.map(function (r) { return r.map(function (v) { return typeof v === "number" ? v : String(v == null ? "" : v); }); }));
    if (widths) ws["!cols"] = widths.map(function (w) { return { wch: w }; });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Attendance");
    XLSX.writeFile(wb, fname + ".xlsx");
}

/* ---------- Multi-class backup ---------- */
async function fetchAttendanceRows(sessions, onProgress) {
    const out = [];
    let done = 0;
    for (const s of sessions) {
        const recs = await recordsForSession(s);
        recs.forEach(function (r) { out.push({ s: s, r: r }); });
        done++;
        if (onProgress) onProgress(done, sessions.length);
    }
    return out;
}

function sortRows(rows) {
    rows.sort(function (a, b) {
        return a.s.date < b.s.date ? -1 : a.s.date > b.s.date ? 1 :
            a.s.id < b.s.id ? -1 : a.s.id > b.s.id ? 1 : ms(a.r.time) - ms(b.r.time);
    });
    return rows;
}

function attendanceTable(rows) {
    const t = [["Date", "Branch", "Year", "Section", "Subject", "Faculty", "Enrollment No.", "Student Name", "Time", "Distance (m)"]];
    sortRows(rows).forEach(function (x) {
        t.push([
            prettyDate(x.s.date), x.s.branch, x.s.year, x.s.section, x.s.subject, x.s.teacherName || "",
            String(x.r.roll || ""), String(x.r.name || ""), timeStr(x.r.time), x.r.dist == null ? "" : x.r.dist
        ]);
    });
    return t;
}

function classesTable(sessions, rows) {
    const counts = {};
    rows.forEach(function (x) { counts[x.s.id] = (counts[x.s.id] || 0) + 1; });
    const sorted = sessions.slice().sort(function (a, b) {
        return a.date < b.date ? 1 : a.date > b.date ? -1 : ms(b.createdAt) - ms(a.createdAt);
    });
    const t = [["Date", "Branch", "Year", "Section", "Subject", "Faculty", "Status", "Present"]];
    sorted.forEach(function (s) {
        t.push([prettyDate(s.date), s.branch, s.year, s.section, s.subject, s.teacherName || "",
            statusText(s), counts[s.id] !== undefined ? counts[s.id] : countOf(s)]);
    });
    return t;
}

function buildBackupWorkbook(sessions, rows) {
    const wb = XLSX.utils.book_new();
    const w1 = XLSX.utils.aoa_to_sheet(classesTable(sessions, rows));
    w1["!cols"] = [22, 38, 8, 9, 26, 22, 12, 9].map(function (w) { return { wch: w }; });
    const w2 = XLSX.utils.aoa_to_sheet(attendanceTable(rows));
    w2["!cols"] = [22, 38, 8, 9, 26, 22, 18, 28, 14, 13].map(function (w) { return { wch: w }; });
    XLSX.utils.book_append_sheet(wb, w1, "Classes");
    XLSX.utils.book_append_sheet(wb, w2, "Attendance");
    return wb;
}

function downloadJSON(obj, fname) {
    downloadText(JSON.stringify(obj, null, 1), fname, "application/json");
}

/* format: "xlsx" | "csv" | "json" */
async function backupSessions(sessions, base, setStatus, format) {
    if (!sessions.length) { setStatus("Please load classes first (Reports / Classes).", true); return; }
    try {
        const rows = await fetchAttendanceRows(sessions, function (i, n) {
            setStatus("Reading " + i + " of " + n + " classes...", false);
        });
        if (format === "json") {
            downloadJSON({
                institution: SETTINGS.institution.name,
                exportedAt: new Date().toISOString(),
                classes: classesTable(sessions, rows),
                attendance: attendanceTable(rows)
            }, base + ".json");
        } else if (format === "csv") {
            downloadText(toCsv(attendanceTable(rows)), base + ".csv", "text/csv");
        } else {
            downloadWorkbook(buildBackupWorkbook(sessions, rows), base + ".xlsx");
        }
        setStatus("Backup downloaded: " + sessions.length + " classes, " + rows.length + " attendance records.", false);
    } catch (e) {
        setStatus("Error: " + friendlyError(e), true);
    }
}

/* ---------- Backup Section (compact copy of old classes) ---------- */
async function deleteInBatches(col) {
    let total = 0;
    while (true) {
        const snap = await col.limit(15).get();
        if (snap.empty) break;
        const batch = db.batch();
        snap.docs.forEach(function (d) { batch.delete(d.ref); });
        await batch.commit();
        total += snap.size;
    }
    return total;
}

/* Moves one class into the Backup Section: the records are stored as one small
   document (archives/{id}), then the detailed documents are deleted. Safe to
   repeat if it is interrupted. */
async function archiveSession(s, onStep) {
    if (s.archived) return 0;
    const base = db.collection("sessions").doc(s.id);
    const aRef = db.collection("archives").doc(s.id);

    const snap = await base.collection("attendance").get();
    const prev = await aRef.get();
    const map = {};
    if (prev.exists) {
        try { JSON.parse(prev.data().data).forEach(function (a) { map[a[0]] = a; }); } catch (e) { /* ignore */ }
    }
    snap.docs.forEach(function (d) {
        const r = d.data();
        map[r.roll] = [r.roll, r.name, ms(r.time), r.dist == null ? null : r.dist];
    });
    const arr = Object.keys(map).map(function (k) { return map[k]; });

    await aRef.set({
        teacherId: s.teacherId, teacherName: s.teacherName || "", date: s.date,
        branch: s.branch, year: s.year, section: s.section, subject: s.subject,
        count: arr.length, data: JSON.stringify(arr),
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });

    let n = 0;
    for (let i = 0; i < snap.docs.length; i += 15) {
        const chunk = snap.docs.slice(i, i + 15);
        const batch = db.batch();
        chunk.forEach(function (d) { batch.delete(d.ref); });
        await batch.commit();
        n += chunk.length;
        if (onStep) onStep(n);
    }
    await deleteInBatches(base.collection("scans"));
    try { await base.collection("live").doc("current").delete(); } catch (e) { /* ignore */ }
    await base.update({ archived: true, active: false, presentCount: arr.length });
    await adjustStats({ liveRecords: -arr.length, compactClasses: 1 });
    s.archived = true;
    s.active = false;
    s.presentCount = arr.length;
    return arr.length;
}

/* Automatic backup: when the estimated storage passes the trigger level, the oldest
   classes are moved to the Backup Section until usage drops to the target level. */
async function runAutoBackup(onStatus, force) {
    const say = function (t) { if (onStatus) onStatus(t); };
    const st = SETTINGS.storage;
    if (!st.autoBackup && !force) { say("Automatic backup is turned off."); return { moved: 0 }; }

    let stats = await getStats();
    const trigger = st.limitMb * st.triggerPercent / 100;
    const target = st.limitMb * st.targetPercent / 100;
    let used = estimateMb(stats);

    if (!force && used < trigger) {
        say("Estimated storage used: " + used.toFixed(1) + " MB. Automatic backup starts at " + trigger.toFixed(0) + " MB, so nothing needs to be moved.");
        return { moved: 0 };
    }
    if (used <= target) {
        say("Estimated storage used: " + used.toFixed(1) + " MB, which is already below the target of " + target.toFixed(0) + " MB.");
        return { moved: 0 };
    }

    const cutoff = dateOffset(st.minKeepDays);
    let day = stats.cursorDate;
    let moved = 0, daysChecked = 0, stopped = false;

    while (day <= cutoff && moved < 30 && daysChecked < 120 && used > target) {
        const list = (await queryAllSessions(day, day)).filter(function (s) { return !s.archived; });
        for (let i = 0; i < list.length; i++) {
            if (moved >= 30) { stopped = true; break; }
            say("Moving class " + (moved + 1) + " to the Backup Section...");
            await archiveSession(list[i]);
            moved++;
        }
        stats = await getStats();
        used = estimateMb(stats);
        if (stopped) break;
        day = nextDay(day);
        daysChecked++;
        await adjustStats({ cursorDate: day });
    }
    say(moved + " class(es) moved to the Backup Section. Estimated storage used: " + used.toFixed(1) + " MB." +
        ((stopped || (used > target && day <= cutoff)) ? " More classes will be moved the next time this runs." : ""));
    return { moved: moved };
}

/* Re-counts storage usage from the classes themselves (uses many reads). */
async function recalcStats(onStatus) {
    const st = SETTINGS.storage;
    onStatus("Reading classes...");
    const list = await queryAllSessions(st.startDate, todayStr());
    const live = list.filter(function (s) { return !s.archived; });
    onStatus("Counting records in " + live.length + " class(es)...");
    await attachCounts(live);
    const liveRecords = live.reduce(function (n, s) { return n + (s._count || 0); }, 0);
    const compactClasses = list.length - live.length;
    const old = await getStats();
    const n = await adjustStats({
        liveRecords: liveRecords - old.liveRecords,
        compactClasses: compactClasses - old.compactClasses
    });
    return n;
}

/* ---------- Second Firebase app (lets the admin create accounts without logging out) ---------- */
function secondaryAuth() {
    let app = firebase.apps.find(function (a) { return a.name === "secondary"; });
    if (!app) app = firebase.initializeApp(firebaseConfig, "secondary");
    return app.auth();
}
