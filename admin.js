/* =====================================================================
   admin.js - Admin Panel. Every section below is an independent view
   that loads only when it is opened.
   ===================================================================== */

let ME = null;
const loaded = {};
const VIEW_INIT = {};

/* ---------- Small helpers ---------- */
function $id(x) { return document.getElementById(x); }

function say(id, text, isErr) {
    const el = $id(id);
    if (!el) return;
    el.innerText = text;
    el.style.color = isErr ? "#f43f5e" : (text ? "#22c55e" : "");
}

function inputField(id, label, value, type, hint) {
    return '<div class="field"><label for="' + id + '">' + esc(label) + '</label>' +
        '<input id="' + id + '" type="' + (type || "text") + '" value="' + esc(value) + '">' +
        (hint ? '<div class="sub" style="margin:4px 0 0;font-size:12px;">' + esc(hint) + '</div>' : '') + '</div>';
}

function selectField(id, label, options, value, hint) {
    return '<div class="field"><label for="' + id + '">' + esc(label) + '</label><select id="' + id + '">' +
        options.map(function (o) {
            return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(value) ? " selected" : "") + '>' + esc(o[1]) + '</option>';
        }).join("") + '</select>' +
        (hint ? '<div class="sub" style="margin:4px 0 0;font-size:12px;">' + esc(hint) + '</div>' : '') + '</div>';
}

function viewHeader(title, text) {
    return '<h2>' + esc(title) + '</h2><p class="sub">' + esc(text) + '</p>';
}

function showView(name) {
    document.querySelectorAll(".navbtn").forEach(function (b) {
        b.classList.toggle("on", b.dataset.view === name);
    });
    document.querySelectorAll(".view").forEach(function (v) {
        v.classList.toggle("on", v.id === "v_" + name);
    });
    if (!loaded[name]) {
        loaded[name] = true;
        try { VIEW_INIT[name]($id("v_" + name)); }
        catch (e) { $id("v_" + name).innerHTML = '<p class="error">' + esc(e.message) + '</p>'; }
    }
    window.scrollTo(0, 0);
}

/* =====================================================================
   OVERVIEW: Dashboard
   ===================================================================== */
VIEW_INIT.dashboard = function (el) {
    el.innerHTML =
        viewHeader("Dashboard", "A live overview of today's classes and system storage.") +
        '<div class="grid">' +
        '<div class="statbox"><div class="sub" style="margin:0;">Classes today</div><div class="stat" id="stClasses">-</div></div>' +
        '<div class="statbox"><div class="sub" style="margin:0;">Live now</div><div class="stat" id="stLive">-</div></div>' +
        '<div class="statbox"><div class="sub" style="margin:0;">Students present today</div><div class="stat" id="stPresent">-</div></div>' +
        '<div class="statbox"><div class="sub" style="margin:0;">Estimated storage</div><div class="stat" id="stStorage">-</div>' +
        '<div class="meter"><div id="stMeter" style="width:0%"></div></div></div></div>' +
        '<p class="sub" id="autoStatus" style="margin-top:12px;"></p>' +
        '<div class="bar" style="margin-top:14px;"><h3>Live classes</h3><button class="ghost sm" id="dashRefresh">Refresh</button></div>' +
        '<div class="tablewrap"><table><thead><tr><th>Class</th><th>Subject</th><th>Faculty</th><th>Present</th><th></th></tr></thead>' +
        '<tbody id="liveRows"></tbody></table></div>' +
        '<h3 style="margin-top:22px;">All classes today</h3>' +
        '<div class="tablewrap"><table><thead><tr><th>Class</th><th>Subject</th><th>Faculty</th><th>Present</th><th>Status</th></tr></thead>' +
        '<tbody id="todayRows"></tbody></table></div>';

    let list = [];

    async function load() {
        $id("liveRows").innerHTML = '<tr><td colspan="5" class="empty">Loading...</td></tr>';
        $id("todayRows").innerHTML = '<tr><td colspan="5" class="empty">Loading...</td></tr>';
        try {
            list = await queryAllSessions(todayStr(), todayStr());
            await attachCounts(list);
            list.sort(function (a, b) { return ms(b.createdAt) - ms(a.createdAt); });
            $id("stClasses").innerText = list.length;
            $id("stLive").innerText = list.filter(function (s) { return s.active; }).length;
            $id("stPresent").innerText = list.reduce(function (n, s) { return n + countOf(s); }, 0);

            const live = list.filter(function (s) { return s.active; });
            $id("liveRows").innerHTML = live.length ? live.map(function (s) {
                return '<tr><td>' + esc(classLabel(s)) + '</td><td>' + esc(s.subject) + '</td><td>' + esc(s.teacherName || "-") +
                    '</td><td><b>' + countOf(s) + '</b></td><td><button class="danger sm" data-end="' + esc(s.id) + '">End class</button></td></tr>';
            }).join("") : '<tr><td colspan="5" class="empty">No class is live right now</td></tr>';

            $id("todayRows").innerHTML = list.length ? list.map(function (s) {
                return '<tr><td>' + esc(classLabel(s)) + '</td><td>' + esc(s.subject) + '</td><td>' + esc(s.teacherName || "-") +
                    '</td><td><b>' + countOf(s) + '</b></td><td>' + statusBadge(s) + '</td></tr>';
            }).join("") : '<tr><td colspan="5" class="empty">No classes have been held today</td></tr>';
        } catch (e) {
            $id("liveRows").innerHTML = '<tr><td colspan="5" class="error">' + esc(friendlyError(e)) + '</td></tr>';
            $id("todayRows").innerHTML = "";
        }
        try {
            const stats = await getStats();
            const used = estimateMb(stats), limit = SETTINGS.storage.limitMb;
            $id("stStorage").innerText = used.toFixed(0) + " MB";
            $id("stMeter").style.width = Math.min(100, used / limit * 100) + "%";
        } catch (e) { $id("stStorage").innerText = "n/a"; }
    }

    $id("liveRows").onclick = async function (e) {
        const b = e.target.closest("button[data-end]");
        if (!b) return;
        const s = list.find(function (x) { return x.id === b.dataset.end; });
        if (!s || !confirm("End the live class of " + (s.teacherName || "this faculty member") + "?")) return;
        try {
            await db.collection("sessions").doc(s.id).update({
                active: false, presentCount: countOf(s),
                endedAt: firebase.firestore.FieldValue.serverTimestamp()
            });
            adjustStats({ liveRecords: countOf(s) });
            toast("The class was ended.");
            load();
        } catch (err) { toast(friendlyError(err), true); }
    };
    $id("dashRefresh").onclick = load;
    load();

    /* Automatic backup check (only moves classes when storage is running low) */
    runAutoBackup(function (t) { say("autoStatus", t, false); }, false)
        .catch(function (e) { say("autoStatus", "Automatic backup could not run: " + friendlyError(e), true); });
};

/* =====================================================================
   PEOPLE: Faculty and Admins
   ===================================================================== */
VIEW_INIT.faculty = function (el) {
    el.innerHTML =
        viewHeader("Faculty and Admins", "Add people, give or remove access, change roles and reset passwords.") +
        '<div class="panel" style="margin-top:0;"><b>Add a person</b>' +
        '<p class="sub">The account is created here. Share the email address and password with the person.</p>' +
        '<div class="grid">' +
        '<input id="fName" placeholder="Full name" maxlength="60">' +
        '<input id="fEmail" type="email" placeholder="Email address">' +
        '<input id="fPass" type="text" placeholder="Password (minimum 6 characters)">' +
        '<select id="fRole"><option value="faculty">Role: Faculty</option><option value="admin">Role: Admin</option></select></div>' +
        '<div class="row"><button id="addBtn">Add</button></div>' +
        '<p id="addMsg" class="sub" style="white-space:pre-line;"></p>' +
        '<details style="margin-top:8px;"><summary class="sub" style="cursor:pointer;">The account already exists in Firebase Authentication? Add by User UID</summary>' +
        '<div class="grid" style="margin-top:8px;"><input id="uName" placeholder="Full name" maxlength="60">' +
        '<input id="uEmail" type="email" placeholder="Email address"><input id="uUid" placeholder="User UID">' +
        '<select id="uRole"><option value="faculty">Role: Faculty</option><option value="admin">Role: Admin</option></select></div>' +
        '<div class="row"><button class="ghost" id="uidBtn">Add by UID</button></div></details></div>' +
        '<div class="tablewrap"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead>' +
        '<tbody id="facRows"></tbody></table></div>';

    let people = [];

    async function load() {
        $id("facRows").innerHTML = '<tr><td colspan="5" class="empty">Loading...</td></tr>';
        try {
            const r = await Promise.all([db.collection("teachers").get(), db.collection("admins").get()]);
            const map = {};
            r[0].docs.forEach(function (d) {
                map[d.id] = { uid: d.id, name: d.data().name, email: d.data().email || "", faculty: true, active: d.data().active !== false, admin: false };
            });
            r[1].docs.forEach(function (d) {
                const m = map[d.id] || { uid: d.id, name: d.data().name, email: d.data().email || "", faculty: false, active: true };
                m.admin = true;
                if (!m.name) m.name = d.data().name;
                if (!m.email) m.email = d.data().email || "";
                map[d.id] = m;
            });
            people = Object.keys(map).map(function (k) { return map[k]; });
            people.sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
            render();
        } catch (e) {
            $id("facRows").innerHTML = '<tr><td colspan="5" class="error">' + esc(friendlyError(e)) + '</td></tr>';
        }
    }

    function render() {
        $id("facRows").innerHTML = people.length ? people.map(function (p, i) {
            const self = p.uid === ME.uid;
            const acts = [];
            acts.push('<button class="ghost sm" data-a="rename" data-i="' + i + '">Rename</button>');
            if (p.email) acts.push('<button class="ghost sm" data-a="reset" data-i="' + i + '">Reset password</button>');
            if (p.faculty && !p.admin) acts.push('<button class="ghost sm" data-a="toggle" data-i="' + i + '">' + (p.active ? "Disable" : "Enable") + '</button>');
            if (!p.admin) acts.push('<button class="ghost sm" data-a="promote" data-i="' + i + '">Make admin</button>');
            if (p.admin && !self) acts.push('<button class="ghost sm" data-a="demote" data-i="' + i + '">Remove admin role</button>');
            if (!self) acts.push('<button class="danger sm" data-a="remove" data-i="' + i + '">Remove access</button>');
            return '<tr><td>' + esc(p.name) + (self ? ' (you)' : '') + '</td><td>' + esc(p.email || "-") + '</td>' +
                '<td>' + (p.admin ? '<span class="badge b-admin">Admin</span>' : '<span class="badge b-done">Faculty</span>') + '</td>' +
                '<td>' + (p.active ? '<span class="badge b-live">Active</span>' : '<span class="badge b-off">Disabled</span>') + '</td>' +
                '<td><div class="acts">' + acts.join("") + '</div></td></tr>';
        }).join("") : '<tr><td colspan="5" class="empty">No people added yet</td></tr>';
    }

    function stamp(extra) {
        return Object.assign({
            createdAt: firebase.firestore.FieldValue.serverTimestamp(), addedBy: ME.uid
        }, extra);
    }

    async function grant(uid, name, email, role) {
        if (role === "admin") {
            await db.collection("admins").doc(uid).set(stamp({ name: name, email: email }));
        } else {
            await db.collection("teachers").doc(uid).set(stamp({ name: name, email: email, active: true }));
        }
    }

    $id("addBtn").onclick = async function () {
        const name = $id("fName").value.trim();
        const email = $id("fEmail").value.trim().toLowerCase();
        const pass = $id("fPass").value;
        const role = $id("fRole").value;
        const btn = $id("addBtn");
        if (name.length < 2) { say("addMsg", "Please enter the full name.", true); return; }
        if (!email) { say("addMsg", "Please enter the email address.", true); return; }
        if (pass.length < 6) { say("addMsg", "The password must be at least 6 characters long.", true); return; }

        btn.disabled = true;
        say("addMsg", "Creating the account...", false);
        let uid = null;
        try {
            const sa = secondaryAuth();
            const cred = await sa.createUserWithEmailAndPassword(email, pass);
            uid = cred.user.uid;
            await sa.signOut();
        } catch (e) {
            btn.disabled = false;
            say("addMsg", e.code === "auth/email-already-in-use"
                ? "This email address already has an account. Copy its User UID from Firebase Authentication and use 'Add by UID' below."
                : authErrorText(e), true);
            return;
        }
        try {
            await grant(uid, name, email, role);
            say("addMsg", "Added successfully.\nEmail: " + email + "\nPassword: " + pass + "\nPlease share these details with the person.", false);
            ["fName", "fEmail", "fPass"].forEach(function (x) { $id(x).value = ""; });
            load();
        } catch (e) {
            say("addMsg", "The account was created but could not be added to the list. User UID: " + uid + ". Use 'Add by UID' below. (" + friendlyError(e) + ")", true);
        }
        btn.disabled = false;
    };

    $id("uidBtn").onclick = async function () {
        const name = $id("uName").value.trim();
        const email = $id("uEmail").value.trim().toLowerCase();
        const uid = $id("uUid").value.trim();
        if (name.length < 2 || !uid) { say("addMsg", "Please enter both the name and the User UID.", true); return; }
        try {
            await grant(uid, name, email, $id("uRole").value);
            say("addMsg", "Added successfully.", false);
            load();
        } catch (e) { say("addMsg", "Error: " + friendlyError(e), true); }
    };

    $id("facRows").onclick = async function (e) {
        const b = e.target.closest("button[data-a]");
        if (!b) return;
        const p = people[+b.dataset.i];
        const a = b.dataset.a;
        try {
            if (a === "rename") {
                const n = (prompt("New name:", p.name) || "").trim();
                if (n.length < 2) return;
                if (p.faculty) await db.collection("teachers").doc(p.uid).update({ name: n });
                if (p.admin) await db.collection("admins").doc(p.uid).update({ name: n });
            } else if (a === "reset") {
                if (!confirm("Send a password reset email to " + p.email + "?")) return;
                await auth.sendPasswordResetEmail(p.email);
                toast("The password reset email has been sent.");
                return;
            } else if (a === "toggle") {
                if (!confirm((p.active ? "Disable access for " : "Enable access for ") + p.name + "?")) return;
                await db.collection("teachers").doc(p.uid).update({ active: !p.active });
            } else if (a === "promote") {
                if (!confirm("Make " + p.name + " an administrator? Administrators can change every setting.")) return;
                await db.collection("admins").doc(p.uid).set(stamp({ name: p.name, email: p.email || "" }));
            } else if (a === "demote") {
                if (!confirm("Remove the admin role from " + p.name + "?")) return;
                await db.collection("admins").doc(p.uid).delete();
            } else if (a === "remove") {
                if (!confirm("Remove all access for " + p.name + "? Their past attendance records are kept.")) return;
                if (p.faculty) await db.collection("teachers").doc(p.uid).delete();
                if (p.admin) await db.collection("admins").doc(p.uid).delete();
            }
            toast("Saved.");
            load();
        } catch (err) { toast(friendlyError(err), true); }
    };

    load();
};

/* =====================================================================
   PEOPLE: Students
   ===================================================================== */
VIEW_INIT.students = function (el) {
    el.innerHTML = viewHeader("Students", "Correct names and enrollment numbers, block a student, or delete a registration.") +
        '<div class="panel" style="margin-top:0;"><div id="studentsBox"></div></div>';
    renderStudentTool("studentsBox", ME, true);
};

/* =====================================================================
   ACADEMICS: Branches, Years, Sections
   ===================================================================== */
VIEW_INIT.lists = function (el) {
    const L = SETTINGS.lists;
    el.innerHTML = viewHeader("Branches, Years and Sections", "One item per line. Faculty see these lists when they start a class.") +
        '<div class="grid">' +
        '<div class="field"><label>Branches</label><textarea id="lBr" rows="9">' + esc(L.branches.join("\n")) + '</textarea></div>' +
        '<div class="field"><label>Years</label><textarea id="lYr" rows="9">' + esc(L.years.join("\n")) + '</textarea></div>' +
        '<div class="field"><label>Sections</label><textarea id="lSec" rows="9">' + esc(L.sections.join("\n")) + '</textarea></div></div>' +
        '<div class="row"><button id="lSave">Save</button><button class="ghost" id="lReset">Load default lists</button></div>' +
        '<p id="lMsg" class="sub"></p>';

    function lines(id) {
        const seen = {};
        return $id(id).value.split("\n").map(function (x) { return x.trim(); })
            .filter(function (x) { return x && !seen[x.toLowerCase()] && (seen[x.toLowerCase()] = true); });
    }

    $id("lReset").onclick = function () {
        $id("lBr").value = DEFAULTS.lists.branches.join("\n");
        $id("lYr").value = DEFAULTS.lists.years.join("\n");
        $id("lSec").value = DEFAULTS.lists.sections.join("\n");
        say("lMsg", "Default lists loaded. Press Save to apply them.", false);
    };

    $id("lSave").onclick = async function () {
        const br = lines("lBr"), yr = lines("lYr"), sec = lines("lSec");
        if (!br.length || !yr.length || !sec.length) { say("lMsg", "Each list needs at least one item.", true); return; }
        if (br.length > 40 || sec.length > 26) { say("lMsg", "Too many items (maximum 40 branches and 26 sections).", true); return; }
        if (br.concat(yr, sec).some(function (x) { return x.length > 80; })) { say("lMsg", "Each item must be 80 characters or fewer.", true); return; }
        try {
            await saveSettingsSection("lists", { branches: br, years: yr, sections: sec });
            say("lMsg", "Saved. Faculty see the new lists the next time they open the page.", false);
        } catch (e) { say("lMsg", "Error: " + friendlyError(e), true); }
    };
};

/* =====================================================================
   ACADEMICS: Class Rosters
   ===================================================================== */
VIEW_INIT.rosters = function (el) {
    el.innerHTML = viewHeader("Class Rosters", "Save the full student list of each class so that downloads can include absent students.") +
        '<div class="panel" style="margin-top:0;"><div id="rosterBox"></div></div>';
    renderRosterTool("rosterBox", ME);
};

/* =====================================================================
   ATTENDANCE: Reports and Downloads
   ===================================================================== */
VIEW_INIT.reports = function (el) {
    el.innerHTML = viewHeader("Reports and Downloads", "Every class of the college. Click a class to see its students, or use Download for Excel / CSV files.") +
        '<div id="browser"></div>' +
        '<div class="panel"><b>Download a backup of the classes listed above</b><div id="backupBox"></div></div>';
    const browser = renderClassBrowser("browser", { me: ME, admin: true });
    renderBackupTool("backupBox", browser, "college_backup");
};

/* =====================================================================
   ATTENDANCE: Settings
   ===================================================================== */
VIEW_INIT.attendance = function (el) {
    const a = SETTINGS.attendance;
    el.innerHTML = viewHeader("Attendance Settings", "Timing, location and class rules. Changes apply immediately to new classes and scans.") +
        '<div class="panel" style="margin-top:0;"><b>How long can a QR code be used?</b>' +
        '<p class="sub" style="margin:6px 0 10px;">A QR code stays valid for this long after it appeared on the faculty screen. ' +
        'This is also how long a student with no internet has to send the attendance (the phone keeps it and sends it automatically).</p>' +
        '<div class="filters">' +
        '<button class="ghost sm" data-preset="45">Strict (45 seconds)</button>' +
        '<button class="ghost sm" data-preset="120">Balanced (2 minutes)</button>' +
        '<button class="ghost sm" data-preset="600">Offline-friendly (10 minutes)</button>' +
        '<button class="ghost sm" data-preset="1800">Very tolerant (30 minutes)</button></div>' +
        '<p class="sub" style="margin:10px 0 0;font-size:12px;">A longer time helps students with weak or no internet, but it also gives someone more time to pass a QR code to a friend who is not in the class. ' +
        'The location check is the main protection against that.</p></div>' +
        '<div class="grid" style="margin-top:14px;">' +
        inputField("sValid", "QR code valid for (seconds)", a.codeValidSec, "number", "Allowed: 15 to 1800.") +
        inputField("sRot", "QR code on screen changes every (seconds)", a.qrRotateSec, "number", "Allowed: 3 to 60. Must be at least 3 seconds shorter than the value on the left.") +
        selectField("sLoc", "Location check", [["1", "On"], ["0", "Off"]], a.locationCheck ? "1" : "0", "Students must be near the faculty's location.") +
        inputField("sRad", "Allowed distance from the classroom (meters)", a.radiusMeters, "number", "Allowed: 20 to 5000.") +
        inputField("sHours", "Close unfinished classes after (hours)", a.maxClassHours, "number", "Allowed: 1 to 24.") +
        '</div>' +
        '<div class="row"><button id="aSave">Save settings</button><button class="ghost" id="aReset">Load default values</button></div>' +
        '<p id="aMsg" class="sub"></p>';

    el.querySelectorAll("button[data-preset]").forEach(function (b) {
        b.onclick = function () { $id("sValid").value = b.dataset.preset; say("aMsg", "Press Save settings to apply this time.", false); };
    });

    $id("aReset").onclick = function () {
        const d = DEFAULTS.attendance;
        $id("sRot").value = d.qrRotateSec; $id("sValid").value = d.codeValidSec;
        $id("sLoc").value = d.locationCheck ? "1" : "0"; $id("sRad").value = d.radiusMeters; $id("sHours").value = d.maxClassHours;
        say("aMsg", "Default values loaded. Press Save to apply them.", false);
    };

    $id("aSave").onclick = async function () {
        const v = {
            qrRotateSec: toInt($id("sRot").value, 0), codeValidSec: toInt($id("sValid").value, 0),
            locationCheck: $id("sLoc").value === "1", radiusMeters: toInt($id("sRad").value, 0),
            maxClassHours: toInt($id("sHours").value, 0)
        };
        if (v.qrRotateSec < 3 || v.qrRotateSec > 60) { say("aMsg", "The QR change interval must be between 3 and 60 seconds.", true); return; }
        if (v.codeValidSec < 15 || v.codeValidSec > 1800) { say("aMsg", "The QR validity must be between 15 and 1800 seconds.", true); return; }
        if (v.codeValidSec < v.qrRotateSec + 3) { say("aMsg", "The QR validity must be at least 3 seconds longer than the change interval.", true); return; }
        if (v.radiusMeters < 20 || v.radiusMeters > 5000) { say("aMsg", "The distance must be between 20 and 5000 meters.", true); return; }
        if (v.maxClassHours < 1 || v.maxClassHours > 24) { say("aMsg", "The class closing time must be between 1 and 24 hours.", true); return; }
        try {
            await saveSettingsSection("attendance", v);
            say("aMsg", "Saved.", false);
        } catch (e) { say("aMsg", "Error: " + friendlyError(e), true); }
    };
};

/* =====================================================================
   DATA: Backup and Storage
   ===================================================================== */
VIEW_INIT.storage = function (el) {
    const s = SETTINGS.storage;
    el.innerHTML = viewHeader("Backup and Storage",
        "Detailed records are kept as long as possible. When the estimated storage passes the trigger level, the oldest classes move to the Backup Section automatically. They stay available under Reports.") +
        '<div class="panel" style="margin-top:0;"><b>Storage now (estimate)</b>' +
        '<div class="stat" id="stUsed">-</div><div class="meter"><div id="stBar" style="width:0%"></div></div>' +
        '<p class="sub" id="stText" style="margin-top:8px;"></p>' +
        '<p class="sub" style="font-size:12px;">This is an estimate based on the number of stored records. For the exact figure open Firebase Console, Firestore, Usage.</p>' +
        '<div class="row"><button id="stRun">Run automatic backup check now</button><button class="ghost" id="stRecalc">Recalculate usage</button></div>' +
        '<p class="sub" id="stMsg"></p></div>' +
        '<div class="panel"><b>Automatic backup rules</b><div class="grid">' +
        selectField("bAuto", "Automatic backup", [["1", "On"], ["0", "Off"]], s.autoBackup ? "1" : "0", "Runs when an administrator opens the Dashboard.") +
        inputField("bLimit", "Storage limit (MB)", s.limitMb, "number", "The free Firebase plan allows 1024 MB.") +
        inputField("bTrig", "Start moving classes at (% of limit)", s.triggerPercent, "number", "Allowed: 20 to 95.") +
        inputField("bTarget", "Stop moving at (% of limit)", s.targetPercent, "number", "Must be lower than the start level.") +
        inputField("bKeep", "Never move classes newer than (days)", s.minKeepDays, "number", "Allowed: 1 to 3650.") +
        inputField("bStart", "System start date", s.startDate, "date", "The first day on which classes were held.") +
        inputField("bBytes", "Estimated size of one record (bytes)", s.bytesPerRecord, "number", "Allowed: 200 to 10000. Leave unchanged if unsure.") +
        '</div><div class="row"><button id="bSave">Save rules</button></div><p id="bMsg" class="sub"></p></div>' +
        '<div class="panel"><b>Move older classes to the Backup Section now</b><div id="archiveBox"></div></div>';

    async function refresh() {
        try {
            const st = await getStats();
            const used = estimateMb(st), limit = SETTINGS.storage.limitMb;
            $id("stUsed").innerText = used.toFixed(1) + " MB of " + limit + " MB";
            $id("stBar").style.width = Math.min(100, used / limit * 100) + "%";
            $id("stText").innerText = st.liveRecords + " detailed records and " + st.compactClasses + " class(es) in the Backup Section.";
        } catch (e) { $id("stUsed").innerText = "Not available"; say("stMsg", friendlyError(e), true); }
    }

    $id("stRun").onclick = async function () {
        $id("stRun").disabled = true;
        try { await runAutoBackup(function (t) { say("stMsg", t, false); }, true); }
        catch (e) { say("stMsg", friendlyError(e), true); }
        $id("stRun").disabled = false;
        refresh();
    };

    $id("stRecalc").onclick = async function () {
        if (!confirm("Recalculating reads every class and can use many of the free daily reads. Continue?")) return;
        $id("stRecalc").disabled = true;
        try { await recalcStats(function (t) { say("stMsg", t, false); }); say("stMsg", "Usage was recalculated.", false); }
        catch (e) { say("stMsg", friendlyError(e), true); }
        $id("stRecalc").disabled = false;
        refresh();
    };

    $id("bSave").onclick = async function () {
        const v = {
            autoBackup: $id("bAuto").value === "1", limitMb: toInt($id("bLimit").value, 0),
            triggerPercent: toInt($id("bTrig").value, 0), targetPercent: toInt($id("bTarget").value, 0),
            minKeepDays: toInt($id("bKeep").value, 0), startDate: $id("bStart").value,
            bytesPerRecord: toInt($id("bBytes").value, 0)
        };
        if (v.limitMb < 50) { say("bMsg", "The storage limit must be at least 50 MB.", true); return; }
        if (v.triggerPercent < 20 || v.triggerPercent > 95) { say("bMsg", "The start level must be between 20 and 95 percent.", true); return; }
        if (v.targetPercent < 10 || v.targetPercent >= v.triggerPercent) { say("bMsg", "The stop level must be at least 10 and lower than the start level.", true); return; }
        if (v.minKeepDays < 1 || v.minKeepDays > 3650) { say("bMsg", "The number of days must be between 1 and 3650.", true); return; }
        if (!v.startDate) { say("bMsg", "Please select the system start date.", true); return; }
        if (v.bytesPerRecord < 200 || v.bytesPerRecord > 10000) { say("bMsg", "The record size must be between 200 and 10000 bytes.", true); return; }
        try { await saveSettingsSection("storage", v); say("bMsg", "Saved.", false); refresh(); }
        catch (e) { say("bMsg", "Error: " + friendlyError(e), true); }
    };

    renderArchiveTool("archiveBox", function (from, to) { return queryAllSessions(from, to); });
    refresh();
};

/* =====================================================================
   DATA: Audit Records
   ===================================================================== */
VIEW_INIT.audit = function (el) {
    el.innerHTML = viewHeader("Audit Records", "A permanent record of removed attendance and student corrections.") +
        '<div class="panel" style="margin-top:0;"><div id="auditBox"></div></div>';
    renderAuditTool("auditBox", { me: ME, admin: true });
};

/* =====================================================================
   SYSTEM: Institution
   ===================================================================== */
VIEW_INIT.institution = function (el) {
    const i = SETTINGS.institution;
    el.innerHTML = viewHeader("Institution", "The name shown on the pages and the email domain students must use to sign in.") +
        '<div class="grid">' +
        inputField("iName", "Institution name", i.name, "text", "") +
        inputField("iDomain", "Student email domain", i.domain, "text", "Without the @ sign, for example mitsgwl.ac.in") + '</div>' +
        '<div class="panel"><b>Important</b><p class="sub" style="margin:6px 0 0;">Changing the email domain immediately changes which students can register and mark attendance. ' +
        'Students who already registered with the old domain will no longer be able to mark attendance.</p></div>' +
        '<div class="row"><button id="iSave">Save</button></div><p id="iMsg" class="sub"></p>';

    $id("iSave").onclick = async function () {
        const name = $id("iName").value.trim();
        const domain = $id("iDomain").value.trim().toLowerCase().replace(/^@/, "");
        if (name.length < 2 || name.length > 80) { say("iMsg", "Please enter the institution name (2 to 80 characters).", true); return; }
        if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) { say("iMsg", "Please enter a valid domain, for example mitsgwl.ac.in", true); return; }
        if (domain !== SETTINGS.institution.domain && !confirm("Change the student email domain to " + domain + "?")) return;
        try { await saveSettingsSection("institution", { name: name, domain: domain }); say("iMsg", "Saved.", false); }
        catch (e) { say("iMsg", "Error: " + friendlyError(e), true); }
    };
};

/* =====================================================================
   SYSTEM: Export Format
   ===================================================================== */
VIEW_INIT.export = function (el) {
    const x = SETTINGS.export;
    el.innerHTML = viewHeader("Export Format", "How the simple student list is laid out in Excel and CSV downloads (for example for upload to the college AMS).") +
        '<div class="grid">' +
        inputField("eC1", "Column 1 title", x.columns[0], "text", "Serial number") +
        inputField("eC2", "Column 2 title", x.columns[1], "text", "Student name") +
        inputField("eC3", "Column 3 title", x.columns[2], "text", "Enrollment number") +
        inputField("eC4", "Column 4 title", x.columns[3], "text", "Attendance status") +
        inputField("ePres", "Label for present students", x.presentLabel, "text", "For example Present or P") +
        inputField("eAbs", "Label for absent students", x.absentLabel, "text", "For example Absent or A") +
        inputField("eSep", "Separator for the absent-digits list", x.separator, "text", "Usually a comma") +
        selectField("eDig", "Default number of last digits", [["3", "3 digits"], ["4", "4 digits"]], x.digits === 4 ? "4" : "3", "Used in the absent list for the AMS.") +
        '</div>' +
        '<div class="row"><button id="eSave">Save</button><button class="ghost" id="eReset">Load default values</button></div>' +
        '<p id="eMsg" class="sub"></p>';

    $id("eReset").onclick = function () {
        const d = DEFAULTS.export;
        ["eC1", "eC2", "eC3", "eC4"].forEach(function (k, i) { $id(k).value = d.columns[i]; });
        $id("ePres").value = d.presentLabel; $id("eAbs").value = d.absentLabel;
        $id("eSep").value = d.separator; $id("eDig").value = String(d.digits);
        say("eMsg", "Default values loaded. Press Save to apply them.", false);
    };

    $id("eSave").onclick = async function () {
        const cols = ["eC1", "eC2", "eC3", "eC4"].map(function (k) { return $id(k).value.trim(); });
        const v = {
            columns: cols, presentLabel: $id("ePres").value.trim(), absentLabel: $id("eAbs").value.trim(),
            separator: $id("eSep").value, digits: toInt($id("eDig").value, 3)
        };
        if (cols.some(function (c) { return !c || c.length > 40; })) { say("eMsg", "Every column needs a title of up to 40 characters.", true); return; }
        if (!v.presentLabel || !v.absentLabel) { say("eMsg", "Please enter both labels.", true); return; }
        if (!v.separator || v.separator.length > 3) { say("eMsg", "The separator must be 1 to 3 characters.", true); return; }
        try { await saveSettingsSection("export", v); say("eMsg", "Saved.", false); }
        catch (e) { say("eMsg", "Error: " + friendlyError(e), true); }
    };
};

/* =====================================================================
   SYSTEM: System Check
   ===================================================================== */
VIEW_INIT.system = function (el) {
    el.innerHTML = viewHeader("System Check", "Run a quick test of the connection, rules and access. Use it whenever something does not work.") +
        '<div class="row"><a class="btn" href="check.html">Open System Check</a></div>' +
        '<div class="panel"><b>Where the data lives</b><p class="sub" style="margin:6px 0 0;">All settings on this panel are stored in the Firestore document settings/app. ' +
        'Faculty, admin, student and class data are stored in their own collections, so nothing here needs a code change.</p></div>';
};

/* =====================================================================
   Start-up
   ===================================================================== */
function gate(msg) { $id("gateMsg").innerText = msg; $id("gateMsg").className = "error"; }

function bootAdmin(user, t) {
    if (!t.isAdmin) { gate("This page is restricted to administrators."); return; }
    ME = { uid: user.uid, name: t.name };
    $id("who").innerText = "Signed in as " + t.name;
    $id("gate").style.display = "none";
    $id("shell").style.display = "flex";

    document.querySelectorAll(".navbtn").forEach(function (b) {
        b.onclick = function () { showView(b.dataset.view); };
    });
    $id("logoutBtn").onclick = function () { auth.signOut(); };
    $id("backBtn").onclick = function () {
        if (document.referrer && history.length > 1) history.back();
        else window.location.href = "index.html?mode=teach";
    };

    loaded.dashboard = true;
    VIEW_INIT.dashboard($id("v_dashboard"));
}

(async function () {
    if (configError) { gate(configError); return; }
    await loadSettings();
    watchTeacher(bootAdmin, function () { window.location.href = "index.html"; }, function (u, e, reason) {
        gate(e ? friendlyError(e) : deniedText(reason));
    });
})();
