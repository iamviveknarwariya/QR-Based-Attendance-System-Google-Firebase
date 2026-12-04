/* =====================================================================
   panels.js - reusable UI widgets used by the faculty Reports page and
   the Admin Panel. Load after config.js, tools.js and the XLSX library.
   ===================================================================== */

function switchTab(names, active) {
    names.forEach(function (t) {
        document.getElementById("tab_" + t).style.display = (t === active) ? "block" : "none";
        document.getElementById("btn_" + t).classList.toggle("on", t === active);
    });
}

function optionsHtml(arr) {
    return arr.map(function (v) { return '<option>' + esc(v) + '</option>'; }).join("");
}

/* ---------- Download dialog (format, present / absent, absent digits) ---------- */
async function openDownloadDialog(s) {
    const bg = document.createElement("div");
    bg.className = "modal-bg";
    bg.innerHTML =
        '<div class="modal">' +
        '<h2>Download attendance</h2>' +
        '<p class="sub">' + esc(prettyDate(s.date)) + ' | ' + esc(classLabel(s)) + ' | ' + esc(s.subject) + '</p>' +
        '<p class="sub" id="dd_load">Loading...</p>' +
        '<div id="dd_body" style="display:none;">' +
        '<label>File format</label>' +
        '<select id="dd_fmt"><option value="xlsx">Excel (.xlsx)</option><option value="csv">CSV (.csv)</option></select>' +
        '<label>Students to include</label>' +
        '<select id="dd_inc"><option value="present">Present students</option>' +
        '<option value="both">Present and absent students</option><option value="absent">Absent students only</option></select>' +
        '<label>Layout</label>' +
        '<select id="dd_lay"><option value="simple">Simple list (Name, Enrollment No., Status)</option>' +
        '<option value="detailed">Detailed report (class, date and time)</option></select>' +
        '<p class="sub" id="dd_info" style="margin-top:10px;"></p>' +
        '<button id="dd_go">Download</button>' +
        '<p class="sub" id="dd_msg"></p>' +
        '<hr class="sep">' +
        '<b style="color:#60a5fa;">Absent list for the AMS (last digits of enrollment numbers)</b>' +
        '<div class="filters" style="margin-top:10px;"><label class="sub" style="margin:0;">Last</label>' +
        '<select id="dd_dg" style="width:80px;"><option>3</option><option>4</option></select>' +
        '<label class="sub" style="margin:0;">digits</label>' +
        '<button class="ghost sm" id="dd_gen">Generate</button></div>' +
        '<textarea id="dd_abs" rows="3" readonly></textarea>' +
        '<button class="ghost" id="dd_copy">Copy to clipboard</button>' +
        '<p class="sub" id="dd_amsg"></p>' +
        '</div>' +
        '<button class="ghost" id="dd_close" style="margin-top:14px;">Close</button>' +
        '</div>';
    document.body.appendChild(bg);

    const $ = function (id) { return bg.querySelector("#" + id); };
    const close = function () { bg.remove(); };
    $("dd_close").onclick = close;
    bg.onclick = function (e) { if (e.target === bg) close(); };

    let recs = [], roster = null, people = [];
    try {
        const r = await Promise.all([recordsForSession(s), getRoster(s)]);
        recs = r[0];
        roster = r[1];
    } catch (e) {
        $("dd_load").className = "error";
        $("dd_load").innerHTML = linkify("Error: " + friendlyError(e));
        return;
    }
    people = buildPeople(recs, roster);

    $("dd_load").style.display = "none";
    $("dd_body").style.display = "block";
    $("dd_dg").value = String(SETTINGS.export.digits === 4 ? 4 : 3);
    $("dd_info").innerText = roster
        ? recs.length + " present and " + people.filter(function (p) { return !p.p; }).length +
          " absent (class roster of " + roster.length + " students)."
        : recs.length + " present. No class roster is saved for this class, so absent students cannot be listed. Add one under Rosters.";

    function say(id, text, isErr) {
        $(id).innerText = text;
        $(id).style.color = isErr ? "#f43f5e" : "";
    }

    $("dd_go").onclick = function () {
        const inc = $("dd_inc").value, fmt = $("dd_fmt").value, lay = $("dd_lay").value;
        say("dd_msg", "", false);
        if (!people.length) { say("dd_msg", "There are no records to download.", true); return; }
        let use = inc, note = "";
        if (!roster && inc !== "present") { use = "present"; note = "No class roster is saved, so only present students were included."; }
        const list = people.filter(function (p) { return use === "both" ? true : (use === "present" ? p.p : !p.p); });
        if (!list.length) { say("dd_msg", "No students match this selection.", true); return; }
        try {
            if (lay === "simple") downloadRows(simpleRows(list), fmt, "list_" + fileBase(s), [8, 30, 20, 14]);
            else downloadRows(detailedRows(s, list), fmt, "report_" + fileBase(s), [22, 38, 8, 9, 26, 22, 18, 28, 12, 14, 13]);
            say("dd_msg", note || "Downloaded " + list.length + " student(s).", false);
        } catch (e) { say("dd_msg", e.message, true); }
    };

    $("dd_gen").onclick = function () {
        if (!roster) { say("dd_amsg", "Add this class roster (Rosters) to generate the absent list.", true); return; }
        const n = parseInt($("dd_dg").value, 10) === 4 ? 4 : 3;
        const r = absentDigits(people, n);
        $("dd_abs").value = r.text;
        say("dd_amsg", r.count
            ? r.count + " absent student(s)." + (r.clashes ? " Warning: some students share the same last " + n + " digits. Try " + (n === 3 ? "4" : "more") + " digits." : "")
            : "No student is absent.", r.clashes > 0);
    };

    $("dd_copy").onclick = async function () {
        const t = $("dd_abs").value;
        if (!t) { say("dd_amsg", "Generate the list first.", true); return; }
        try { await navigator.clipboard.writeText(t); }
        catch (e) { $("dd_abs").select(); document.execCommand("copy"); }
        say("dd_amsg", "Copied to the clipboard.", false);
    };
}

/* ---------- Class browser ---------- */
function renderClassBrowser(containerId, opt) {
    const c = document.getElementById(containerId);
    const id = function (x) { return containerId + "_" + x; };
    const $ = function (x) { return document.getElementById(id(x)); };
    const admin = !!opt.admin, me = opt.me;
    const cols = admin ? 7 : 6;
    let sessions = [], current = null, records = [];

    c.innerHTML =
        '<div class="panel" style="margin-top:0;"><div class="filters">' +
        '<label class="sub" style="margin:0;">From</label><input type="date" id="' + id("from") + '">' +
        '<label class="sub" style="margin:0;">To</label><input type="date" id="' + id("to") + '">' +
        (admin ? '<select id="' + id("br") + '"></select>' : '') +
        '<input type="search" id="' + id("q") + '" placeholder="Search subject or faculty" style="min-width:170px;">' +
        '<button class="sm" id="' + id("load") + '">Load</button></div>' +
        '<p class="sub" id="' + id("note") + '" style="margin:8px 0 0;"></p></div>' +
        '<p class="error" id="' + id("err") + '"></p>' +
        '<div class="tablewrap"><table class="clickable"><thead><tr><th>Date</th><th>Class</th><th>Subject</th>' +
        (admin ? '<th>Faculty</th>' : '') + '<th>Present</th><th>Status</th><th>Download</th></tr></thead>' +
        '<tbody id="' + id("rows") + '"></tbody></table></div>' +
        '<div class="panel" id="' + id("head") + '" style="display:none;"></div>' +
        '<div class="tablewrap"><table id="' + id("att") + '" style="display:none;"><thead><tr><th>#</th><th>Name</th>' +
        '<th>Enrollment No.</th><th>Time</th><th>Distance (m)</th><th>Source</th><th></th></tr></thead>' +
        '<tbody id="' + id("arows") + '"></tbody></table></div>';

    $("from").value = dateOffset(admin ? 7 : 30);
    $("to").value = todayStr();
    if (admin) {
        $("br").innerHTML = '<option value="">All branches</option>' + optionsHtml(SETTINGS.lists.branches);
    }

    function showErr(e) { $("err").innerHTML = linkify(friendlyError(e)); }
    function clearErr() { $("err").innerText = ""; }

    function visible() {
        const q = $("q").value.trim().toLowerCase();
        if (!q) return sessions;
        return sessions.filter(function (s) {
            return (s.subject + " " + (s.teacherName || "") + " " + s.branch).toLowerCase().indexOf(q) >= 0;
        });
    }

    function renderRows() {
        const list = visible();
        const tbody = $("rows");
        if (!list.length) {
            tbody.innerHTML = '<tr><td colspan="' + cols + '" class="empty">No classes found. Change the dates or search and press Load.</td></tr>';
            return;
        }
        tbody.innerHTML = list.map(function (s) {
            return '<tr class="crow ' + (current && current.id === s.id ? "sel" : "") + '" data-id="' + esc(s.id) + '">' +
                '<td>' + esc(prettyDate(s.date)) + '</td><td>' + esc(classLabel(s)) + '</td><td>' + esc(s.subject) + '</td>' +
                (admin ? '<td>' + esc(s.teacherName || "-") + '</td>' : '') +
                '<td><b>' + countOf(s) + '</b></td><td>' + statusBadge(s) + '</td>' +
                '<td><button class="ghost sm" data-dl="' + esc(s.id) + '">Download</button></td></tr>';
        }).join("");
    }

    function renderDetails() {
        const head = $("head"), table = $("att");
        if (!current) { head.style.display = "none"; table.style.display = "none"; return; }
        head.style.display = "block";
        head.innerHTML = 'On <b>' + esc(prettyDate(current.date)) + '</b>, <b>' + records.length + '</b> student(s) were marked present in <b>' +
            esc(classLabel(current)) + '</b> &mdash; ' + esc(current.subject) +
            (current.teacherName ? ' (' + esc(current.teacherName) + ')' : '') + '.' +
            (current.archived ? ' This class is stored in the Backup Section.' : '');
        table.style.display = "table";
        const tbody = $("arows");
        if (!records.length) { tbody.innerHTML = '<tr><td colspan="7" class="empty">No attendance records</td></tr>'; return; }
        tbody.innerHTML = records.map(function (r, i) {
            const src = r.via === "queued" ? "Offline sync" : (r.via ? "Online" : "-");
            return '<tr><td>' + (i + 1) + '</td><td>' + esc(r.name) + '</td><td>' + esc(r.roll) + '</td>' +
                '<td>' + esc(timeStr(r.time) || "-") + '</td>' +
                '<td>' + (r.dist == null ? "-" : esc(r.dist)) + '</td><td>' + esc(src) + '</td>' +
                '<td><div class="acts"><button class="ghost sm" data-fix="' + esc(r.roll) + '">Fix details</button>' +
                (current.archived ? '' : '<button class="danger sm" data-remove="' + esc(r.roll) + '">Remove</button>') + '</div></td></tr>';
        }).join("");
    }

    async function load() {
        clearErr();
        const from = $("from").value, to = $("to").value;
        if (admin && (!from || !to)) { showErr({ message: "Please select both dates." }); return; }
        $("rows").innerHTML = '<tr><td colspan="' + cols + '" class="empty">Loading...</td></tr>';
        try {
            let list = admin ? await queryAllSessions(from, to) : await querySessions(me.uid, from, to);
            if (admin && $("br").value) list = list.filter(function (s) { return s.branch === $("br").value; });
            list.sort(function (a, b) {
                return a.date < b.date ? 1 : a.date > b.date ? -1 : ms(b.createdAt) - ms(a.createdAt);
            });
            await attachCounts(list);
            sessions = list; current = null; records = [];
            $("note").innerText = sessions.length + " class(es) found." +
                (indexFallback && !admin ? " Tip: creating the Firestore index (sessions: teacherId, date) makes this page faster." : "");
            renderRows(); renderDetails();
        } catch (e) { $("rows").innerHTML = ""; showErr(e); }
    }

    async function select(sid) {
        clearErr();
        current = sessions.find(function (s) { return s.id === sid; }) || null;
        records = [];
        try {
            if (current) {
                records = await recordsForSession(current);
                if (!current.archived) current._count = records.length;
            }
            renderRows(); renderDetails();
        } catch (e) { showErr(e); }
    }

    async function removeRecord(roll) {
        if (!current || current.archived) return;
        const rec = records.find(function (r) { return r.roll === roll; });
        if (!rec) return;
        const reason = (prompt("Enter the reason for removing this attendance record (minimum 3 characters):") || "").trim();
        if (reason.length < 3) { showErr({ message: "A reason is required. The record was not removed." }); return; }
        if (!confirm("Remove the attendance of " + rec.name + " (" + roll + ")?\nReason: " + reason)) return;

        const base = db.collection("sessions").doc(current.id);
        const batch = db.batch();
        batch.delete(base.collection("attendance").doc(roll));
        batch.set(db.collection("removals").doc(), {
            sessionId: current.id, teacherId: current.teacherId,
            roll: roll, name: rec.name, reason: reason.slice(0, 200),
            removedBy: me.uid, removedByName: me.name,
            time: firebase.firestore.FieldValue.serverTimestamp(),
            branch: current.branch, year: current.year, section: current.section,
            subject: current.subject, date: current.date
        });
        try {
            await batch.commit();
            await select(current.id);
            try { await base.update({ presentCount: current._count }); current.presentCount = current._count; } catch (e) { /* ignore */ }
            await adjustStats({ liveRecords: -1 });
            renderRows();
            toast("Attendance record removed.");
        } catch (e) { showErr(e); }
    }

    $("load").onclick = load;
    $("q").oninput = renderRows;
    $("rows").onclick = function (e) {
        const b = e.target.closest("button[data-dl]");
        if (b) {
            const s = sessions.find(function (x) { return x.id === b.dataset.dl; });
            if (s) openDownloadDialog(s);
            return;
        }
        const tr = e.target.closest("tr[data-id]");
        if (tr) select(tr.dataset.id);
    };
    $("arows").onclick = async function (e) {
        const b = e.target.closest("button[data-remove]");
        if (b) { removeRecord(b.dataset.remove); return; }
        const f = e.target.closest("button[data-fix]");
        if (!f) return;
        const rec = records.find(function (r) { return r.roll === f.dataset.fix; });
        if (!rec) return;
        try {
            const st = await findStudent(rec);
            if (!st) { showErr({ message: "This student's registration was not found. It may have been deleted." }); return; }
            openStudentEditor(st, me, admin, function () { select(current.id); });
        } catch (err) { showErr(err); }
    };

    load();

    return {
        getSessions: function () { return sessions; },
        range: function () { return { from: $("from").value, to: $("to").value }; },
        reload: load
    };
}

/* ---------- Student editor (fix name / enrollment, block, delete registration) ---------- */
/* student = {uid, name, roll, email, blocked}. onDone(updatedStudentOrNull, message) is called after a change. */
function openStudentEditor(student, me, admin, onDone) {
    const s = student;
    const bg = document.createElement("div");
    bg.className = "modal-bg";
    bg.innerHTML =
        '<div class="modal"><h2>Fix student details</h2>' +
        '<p class="sub">' + esc(s.email) + (s.blocked ? ' &mdash; <b>blocked</b>' : '') + '</p>' +
        '<label>Full name</label><input id="se_name" maxlength="60" value="' + esc(s.name) + '">' +
        '<label>Enrollment number</label><input id="se_roll" maxlength="20" value="' + esc(s.roll) + '">' +
        '<p class="sub" style="margin-top:10px;">Attendance that was already recorded keeps the old enrollment number. Every change is saved in the audit record.</p>' +
        '<button id="se_save">Save correction</button>' +
        (admin ? '<div class="row"><button class="ghost" id="se_block">' + (s.blocked ? "Unblock student" : "Block student") + '</button>' +
            '<button class="danger" id="se_del">Delete registration</button></div>' : '') +
        '<p class="sub" id="se_msg"></p>' +
        '<button class="ghost" id="se_close" style="margin-top:10px;">Close</button></div>';
    document.body.appendChild(bg);

    const $ = function (id) { return bg.querySelector("#" + id); };
    const close = function () { bg.remove(); };
    const say = function (t, isErr) { $("se_msg").innerText = t; $("se_msg").style.color = isErr ? "#f43f5e" : ""; };
    $("se_close").onclick = close;
    bg.onclick = function (e) { if (e.target === bg) close(); };

    $("se_save").onclick = async function () {
        const name = $("se_name").value.trim();
        const roll = normRoll($("se_roll").value);
        if (name.length < 2 || name.length > 60) { say("Enter a valid name.", true); return; }
        if (/\d/.test(name)) { say("The name must not contain numbers.", true); return; }
        if (!/^[A-Z0-9-]{3,20}$/.test(roll)) { say("Enter a valid enrollment number (3 to 20 letters or digits).", true); return; }
        if (name === s.name && roll === s.roll) { say("There are no changes to save.", true); return; }
        if (!confirm("Change this student's details?\n\nName: " + s.name + " -> " + name + "\nEnrollment: " + s.roll + " -> " + roll)) return;

        const upd = { name: name, roll: roll, email: s.email };
        if (s.blocked) upd.blocked = true;
        const batch = db.batch();
        batch.update(db.collection("students").doc(s.uid), upd);
        if (roll !== s.roll) {
            batch.delete(db.collection("rolls").doc(s.roll));
            batch.set(db.collection("rolls").doc(roll), { uid: s.uid });
        }
        batch.set(db.collection("corrections").doc(), {
            studentUid: s.uid, email: s.email,
            oldName: s.name, oldRoll: s.roll, newName: name, newRoll: roll,
            changedBy: me.uid, changedByName: me.name,
            time: firebase.firestore.FieldValue.serverTimestamp()
        });
        try {
            await batch.commit();
            close();
            toast("The student's details were updated.");
            if (onDone) onDone(Object.assign({}, s, { name: name, roll: roll }));
        } catch (e) {
            say(e.code === "permission-denied"
                ? "The change could not be saved. The new enrollment number may already belong to another student."
                : "Error: " + friendlyError(e), true);
        }
    };

    if (admin) {
        $("se_block").onclick = async function () {
            const block = !s.blocked;
            if (!confirm((block ? "Block " : "Unblock ") + s.name + "?")) return;
            const upd = { name: s.name, roll: s.roll, email: s.email };
            if (block) upd.blocked = true;
            try {
                await db.collection("students").doc(s.uid).set(upd);
                const n = Object.assign({}, s, { blocked: block });
                if (!block) delete n.blocked;
                close();
                toast(block ? "The student is blocked and cannot mark attendance." : "The student is active again.");
                if (onDone) onDone(n);
            } catch (e) { say("Error: " + friendlyError(e), true); }
        };
        $("se_del").onclick = async function () {
            if (!confirm("Delete the registration of " + s.name + " (" + s.roll + ")?\nThe student will have to register again. Past attendance records are kept.")) return;
            const batch = db.batch();
            batch.delete(db.collection("students").doc(s.uid));
            batch.delete(db.collection("rolls").doc(s.roll));
            try {
                await batch.commit();
                close();
                toast("The registration was deleted.");
                if (onDone) onDone(null);
            } catch (e) { say("Error: " + friendlyError(e), true); }
        };
    }
}

/* Finds the student behind an attendance row (by account id, or by enrollment number for archived classes) */
async function findStudent(rec) {
    if (rec.uid) {
        const d = await db.collection("students").doc(rec.uid).get();
        if (d.exists) return Object.assign({ uid: d.id }, d.data());
    }
    const q = await db.collection("students").where("roll", "==", rec.roll).limit(1).get();
    if (!q.empty) return Object.assign({ uid: q.docs[0].id }, q.docs[0].data());
    return null;
}

/* ---------- Student search ---------- */
function renderStudentTool(containerId, me, admin) {
    const c = document.getElementById(containerId);
    const id = function (x) { return containerId + "_" + x; };
    const $ = function (x) { return document.getElementById(id(x)); };
    let found = [];

    c.innerHTML =
        '<p class="sub">Search by enrollment number, email address, or the beginning of the name, then press Edit to fix the name or enrollment number' +
        (admin ? ', block the student, or delete the registration' : '') + '. You can also press <b>Fix details</b> next to a student inside any class under Reports.</p>' +
        '<div class="filters"><input id="' + id("q") + '" placeholder="Enrollment no. / email / name" style="min-width:240px;">' +
        '<button class="sm" id="' + id("go") + '">Search</button></div>' +
        '<p class="sub" id="' + id("msg") + '" style="margin-top:10px;"></p>' +
        '<div class="tablewrap"><table><thead><tr><th>Name</th><th>Enrollment No.</th><th>Email</th><th>Status</th><th></th></tr></thead>' +
        '<tbody id="' + id("rows") + '"></tbody></table></div>';

    function say(t, isErr) { $("msg").innerText = t; $("msg").style.color = isErr ? "#f43f5e" : ""; }

    function renderRows() {
        $("rows").innerHTML = found.length ? found.map(function (s, i) {
            return '<tr><td>' + esc(s.name) + '</td><td>' + esc(s.roll) + '</td><td>' + esc(s.email) + '</td>' +
                '<td>' + (s.blocked ? '<span class="badge b-off">Blocked</span>' : '<span class="badge b-done">Active</span>') + '</td>' +
                '<td><button class="ghost sm" data-i="' + i + '">Edit</button></td></tr>';
        }).join("") : '<tr><td colspan="5" class="empty">No students found</td></tr>';
    }

    async function search() {
        const q = $("q").value.trim();
        if (q.length < 2) { say("Enter at least 2 characters.", true); return; }
        say("Searching...", false);
        let query = db.collection("students");
        if (q.indexOf("@") >= 0) query = query.where("email", "==", q.toLowerCase());
        else if (/\d/.test(q)) query = query.where("roll", "==", normRoll(q));
        else {
            const cap = q.charAt(0).toUpperCase() + q.slice(1);
            query = query.where("name", ">=", cap).where("name", "<=", cap + "\uf8ff");
        }
        try {
            const snap = await query.limit(20).get();
            found = snap.docs.map(function (d) { return Object.assign({ uid: d.id }, d.data()); });
            say(found.length + " student(s) found.", false);
            renderRows();
        } catch (e) { say("Error: " + friendlyError(e), true); }
    }

    $("go").onclick = search;
    $("q").onkeydown = function (e) { if (e.key === "Enter") search(); };
    $("rows").onclick = function (e) {
        const b = e.target.closest("button[data-i]");
        if (!b) return;
        const i = +b.dataset.i;
        openStudentEditor(found[i], me, admin, function (updated) {
            if (updated === null) found.splice(i, 1); else found[i] = updated;
            renderRows();
        });
    };
    renderRows();
}

/* ---------- Class roster ---------- */
function renderRosterTool(containerId, me) {
    const c = document.getElementById(containerId);
    const id = function (x) { return containerId + "_" + x; };
    const $ = function (x) { return document.getElementById(id(x)); };
    const L = SETTINGS.lists;

    c.innerHTML =
        '<p class="sub">A roster is the full list of students in a class. With a roster, downloads can include absent students. ' +
        'Enter one student per line as <b>Enrollment No., Name</b>, or upload an Excel/CSV file with these two columns.</p>' +
        '<div class="filters"><select id="' + id("br") + '">' + optionsHtml(L.branches) + '</select>' +
        '<select id="' + id("yr") + '">' + optionsHtml(L.years) + '</select>' +
        '<select id="' + id("sec") + '">' + optionsHtml(L.sections) + '</select>' +
        '<input type="file" id="' + id("file") + '" accept=".xlsx,.xls,.csv" style="max-width:260px;"></div>' +
        '<textarea id="' + id("txt") + '" rows="10" placeholder="BTCS26O1151, Student Name"></textarea>' +
        '<div class="row"><button id="' + id("save") + '">Save roster</button></div>' +
        '<p class="sub" id="' + id("msg") + '"></p>';

    function say(t, isErr) { $("msg").innerText = t; $("msg").style.color = isErr ? "#f43f5e" : ""; }
    function key() { return rosterKey($("br").value, $("yr").value, $("sec").value); }

    async function loadRoster() {
        $("txt").value = "";
        say("Loading...", false);
        try {
            const d = await db.collection("rosters").doc(key()).get();
            if (d.exists) {
                const list = d.data().students || [];
                $("txt").value = list.map(function (s) { return s.roll + ", " + s.name; }).join("\n");
                say(list.length + " student(s) in this roster. Last updated by " + (d.data().updatedByName || "-") + ".", false);
            } else {
                say("No roster is saved for this class yet.", false);
            }
        } catch (e) { say("Error: " + friendlyError(e), true); }
    }

    function parseText(text) {
        const out = [], seen = {}, bad = [];
        text.split(/\r?\n/).forEach(function (line) {
            const t = line.trim();
            if (!t) return;
            const parts = t.split(/[,\t;]/).map(function (x) { return x.trim(); }).filter(function (x) { return x !== ""; });
            const roll = normRoll(parts[0]);
            const name = parts.slice(1).join(" ").trim();
            if (!/^[A-Z0-9-]{3,20}$/.test(roll) || name.length < 2 || !/\d/.test(roll)) { bad.push(t); return; }
            if (seen[roll]) return;
            seen[roll] = true;
            out.push({ roll: roll, name: name.slice(0, 60) });
        });
        return { list: out, bad: bad };
    }

    async function save() {
        const r = parseText($("txt").value);
        if (!r.list.length) { say("Enter at least one student.", true); return; }
        if (r.list.length > 400) { say("A roster can contain at most 400 students.", true); return; }
        if (r.bad.length && !confirm(r.bad.length + " line(s) could not be read and will be skipped, for example:\n" +
            r.bad.slice(0, 3).join("\n") + "\n\nContinue?")) return;
        try {
            await db.collection("rosters").doc(key()).set({
                branch: $("br").value, year: $("yr").value, section: $("sec").value,
                students: r.list, updatedBy: me.uid, updatedByName: me.name,
                updatedAt: firebase.firestore.FieldValue.serverTimestamp()
            });
            say("Roster saved: " + r.list.length + " student(s).", false);
        } catch (e) { say("Error: " + friendlyError(e), true); }
    }

    $("file").onchange = async function (e) {
        const f = e.target.files[0];
        if (!f) return;
        try {
            if (typeof XLSX === "undefined") throw new Error("The Excel library could not be loaded.");
            const wb = XLSX.read(await f.arrayBuffer(), { type: "array" });
            const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: "" });
            $("txt").value = rows.filter(function (r) { return r.length >= 2 && /\d/.test(String(r[0])); })
                .map(function (r) { return String(r[0]).trim() + ", " + String(r[1]).trim(); }).join("\n");
            say("File loaded. Review the list and click Save roster.", false);
        } catch (err) { say("Could not read the file: " + err.message, true); }
        e.target.value = "";
    };

    ["br", "yr", "sec"].forEach(function (x) { $(x).onchange = loadRoster; });
    $("save").onclick = save;
    loadRoster();
}

/* ---------- Audit records ---------- */
function renderAuditTool(containerId, opt) {
    const c = document.getElementById(containerId);
    const id = function (x) { return containerId + "_" + x; };
    const $ = function (x) { return document.getElementById(id(x)); };
    const admin = !!opt.admin, me = opt.me;
    let header = [], data = [];

    c.innerHTML =
        '<p class="sub">These records cannot be edited or deleted.' + (admin ? ' The latest 300 entries are shown.' : ' Your own entries are shown.') + '</p>' +
        '<div class="filters"><select id="' + id("kind") + '"><option value="rem">Removed attendance</option>' +
        '<option value="cor">Student corrections</option></select>' +
        '<button class="ghost sm" id="' + id("dl") + '">Download Excel</button></div>' +
        '<p class="error" id="' + id("err") + '"></p>' +
        '<div class="tablewrap"><table><thead id="' + id("th") + '"></thead><tbody id="' + id("tb") + '"></tbody></table></div>';

    async function load() {
        $("err").innerText = "";
        const kind = $("kind").value;
        try {
            let q;
            if (kind === "rem") {
                q = admin ? db.collection("removals").orderBy("time", "desc").limit(300)
                          : db.collection("removals").where("removedBy", "==", me.uid);
            } else {
                q = admin ? db.collection("corrections").orderBy("time", "desc").limit(300)
                          : db.collection("corrections").where("changedBy", "==", me.uid);
            }
            const snap = await q.get();
            const list = snap.docs.map(function (d) { return d.data(); }).sort(function (a, b) { return ms(b.time) - ms(a.time); });
            if (kind === "rem") {
                header = ["When", "By", "Class date", "Class", "Subject", "Enrollment No.", "Student Name", "Reason"];
                data = list.map(function (r) {
                    return [dateTimeStr(r.time), r.removedByName || "", prettyDate(r.date),
                        r.branch + " | " + r.year + " Year | Sec " + r.section, r.subject, r.roll, r.name, r.reason];
                });
            } else {
                header = ["When", "By", "Email", "Old name", "Old enrollment", "New name", "New enrollment"];
                data = list.map(function (r) {
                    return [dateTimeStr(r.time), r.changedByName || "", r.email, r.oldName, r.oldRoll, r.newName, r.newRoll];
                });
            }
            $("th").innerHTML = "<tr>" + header.map(function (h) { return "<th>" + esc(h) + "</th>"; }).join("") + "</tr>";
            $("tb").innerHTML = data.length
                ? data.map(function (r) { return "<tr>" + r.map(function (v) { return "<td>" + esc(v) + "</td>"; }).join("") + "</tr>"; }).join("")
                : '<tr><td colspan="' + header.length + '" class="empty">No records yet</td></tr>';
        } catch (e) { $("err").innerHTML = linkify(friendlyError(e)); }
    }

    $("kind").onchange = load;
    $("dl").onclick = function () {
        if (!data.length) { $("err").innerText = "There are no records to download."; return; }
        try {
            downloadRows([header].concat(data), "xlsx",
                ($("kind").value === "rem" ? "removal_record_" : "correction_record_") + todayStr(),
                header.map(function () { return 26; }));
        } catch (e) { $("err").innerText = e.message; }
    };

    load();
}

/* ---------- Backup download ---------- */
function renderBackupTool(containerId, browser, prefix) {
    const c = document.getElementById(containerId);
    const id = function (x) { return containerId + "_" + x; };
    c.innerHTML =
        '<p class="sub">Downloads every class in the date range selected under Reports. Files are saved on your own computer, ' +
        'so there is no storage limit and no cost. Keep a copy on Google Drive or a pen drive.</p>' +
        '<div class="row"><button id="' + id("x") + '">Excel (.xlsx)</button>' +
        '<button class="ghost" id="' + id("c") + '">CSV (.csv)</button>' +
        '<button class="ghost" id="' + id("j") + '">JSON (.json)</button></div>' +
        '<p class="sub" id="' + id("s") + '"></p>';
    const status = document.getElementById(id("s"));
    const say = function (t, e) { status.innerText = t; status.style.color = e ? "#f43f5e" : ""; };
    const run = function (fmt) {
        const r = browser.range();
        backupSessions(browser.getSessions(), prefix + "_" + (r.from || "start") + "_to_" + (r.to || "end"), say, fmt);
    };
    document.getElementById(id("x")).onclick = function () { run("xlsx"); };
    document.getElementById(id("c")).onclick = function () { run("csv"); };
    document.getElementById(id("j")).onclick = function () { run("json"); };
}

/* ---------- Move older classes to the Backup Section now ---------- */
function renderArchiveTool(containerId, fetchFn) {
    const c = document.getElementById(containerId);
    const id = function (x) { return containerId + "_" + x; };
    const $ = function (x) { return document.getElementById(id(x)); };
    let list = [];

    c.innerHTML =
        '<p class="sub">Moves older classes to the Backup Section now. Their records stay available under Reports and can still be downloaded, ' +
        'but they use far less storage.</p>' +
        '<div class="filters"><label class="sub" style="margin:0;">Classes before</label>' +
        '<input type="date" id="' + id("cut") + '">' +
        '<button class="ghost sm" id="' + id("find") + '">Find classes</button></div>' +
        '<p class="sub" id="' + id("info") + '"></p>' +
        '<div class="row"><button id="' + id("go") + '" disabled>Move to Backup Section</button></div>' +
        '<p class="sub" id="' + id("prog") + '"></p>';

    $("cut").value = dateOffset(SETTINGS.storage.minKeepDays);

    function say(el, text, isErr) { el.innerText = text; el.style.color = isErr ? "#f43f5e" : ""; }

    $("find").onclick = async function () {
        const cut = $("cut").value;
        $("go").disabled = true;
        if (!cut) { say($("info"), "Please select a date.", true); return; }
        say($("info"), "Searching...", false);
        try {
            const all = await fetchFn("", cut);
            list = all.filter(function (s) { return !s.archived && s.date < cut; });
            say($("info"), list.length + " class(es) found before " + cut + " that are not in the Backup Section yet.", false);
            $("go").disabled = list.length === 0;
            say($("prog"), "", false);
        } catch (e) { say($("info"), "Error: " + friendlyError(e), true); }
    };

    $("go").onclick = async function () {
        if (!confirm("Move " + list.length + " class(es) to the Backup Section?\nTheir records stay available under Reports.")) return;
        $("go").disabled = true;
        let moved = 0;
        try {
            for (let i = 0; i < list.length; i++) {
                say($("prog"), "Moving class " + (i + 1) + " of " + list.length + "...", false);
                await archiveSession(list[i]);
                moved++;
            }
            say($("prog"), "Done. " + moved + " class(es) were moved to the Backup Section.", false);
            list = [];
            say($("info"), "", false);
        } catch (e) {
            say($("prog"), "Stopped after " + moved + " class(es): " + friendlyError(e) +
                " (The free plan allows 20,000 deletions per day. Try again tomorrow.)", true);
        }
    };
}
