(function () {
  const $ = id => document.getElementById(id);
  if (!$('loading')) return;
  const params = new URLSearchParams(location.search);
  const config = window.CAMPUSFLOW_FIREBASE_CONFIG || {};
  let auth, db, user, workspace, member, records = [], mode = 'personal';
  const defaults = {defaultStatus:'Present', dayStart:'09:00', exportName:'attendance'};
  const show = (id, visible) => { $(id).hidden = !visible; };
  const message = (id, value) => { $(id).textContent = value; };
  const localDate = () => {
    const d = new Date();
    const start = workspace ? preferences().dayStart : '00:00';
    const now = String(d.getHours()).padStart(2,'0') + ':' + String(d.getMinutes()).padStart(2,'0');
    if (now < start) d.setDate(d.getDate()-1);
    return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
  };
  const personal = () => workspace && workspace.data.type === 'Personal';
  const manager = () => member && ['owner','admin'].includes(member.role);
  const canRecord = () => !!member;
  const ownRecord = () => personal() || (member && member.role === 'student');
  const roleLabel = role => ({owner:'Owner',admin:'Admin',faculty:'Member',student:'Participant'}[role] || 'Member');
  function reportError(id, error) {
    message(id, error && error.message ? error.message : 'Something went wrong. Please try again.');
  }
  function tab(name) {
    document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
    document.querySelectorAll('.panel').forEach(p => p.classList.toggle('active', p.id === name));
  }
  function openCreate(kind) {
    mode = kind;
    message('createStatus','');
    message('createTitle', kind === 'personal' ? 'Create personal workspace' : 'Create organization');
    show('typeLabel', kind === 'organization');
    $('newName').value = kind === 'personal' ? (user.displayName || 'My personal workspace') : '';
    show('createModal', true);
    $('newName').focus();
  }
  async function createWorkspace() {
    const name = $('newName').value.trim();
    if (name.length < 2) throw Error('Enter a workspace name.');
    const ref = db.collection('institutions').doc();
    const batch = db.batch();
    batch.set(ref, {name, type:mode === 'personal' ? 'Personal' : $('newType').value, ownerUid:user.uid, status:'active', createdAt:firebase.firestore.FieldValue.serverTimestamp()});
    batch.set(ref.collection('members').doc(user.uid), {uid:user.uid, name:user.displayName || user.email, email:user.email.toLowerCase(), role:'owner', status:'active', createdAt:firebase.firestore.FieldValue.serverTimestamp()});
    await batch.commit();
    location.href = 'workspace.html?institution=' + encodeURIComponent(ref.id);
  }
  async function listWorkspaces() {
    const snap = await db.collectionGroup('members').where('uid','==',user.uid).where('status','==','active').get();
    const result = [];
    for (const doc of snap.docs) {
      const ref = doc.ref.parent.parent;
      if (!ref) continue;
      const item = await ref.get();
      if (item.exists && item.data().status === 'active') result.push({id:ref.id, ref, data:item.data(), member:doc.data()});
    }
    return result;
  }
  function renderChooser(items) {
    const host = $('existing');
    host.replaceChildren();
    for (const item of items) {
      const a = document.createElement('a');
      a.className = 'invite-row';
      a.href = 'workspace.html?institution=' + encodeURIComponent(item.id);
      a.textContent = item.data.name + ' · ' + item.data.type;
      host.append(a);
    }
    show('chooser', true);
    const requested = params.get('mode');
    if (requested === 'personal' || requested === 'organization') openCreate(requested);
  }
  function cellRow(body, values) {
    const row = document.createElement('tr');
    values.forEach(value => { const td = document.createElement('td'); td.textContent = value == null ? '—' : String(value); row.append(td); });
    body.append(row);
  }
  function renderRecords() {
    const body = $('recordsTable');
    body.replaceChildren();
    for (const record of records) {
      const time = record.createdAt && record.createdAt.toDate ? record.createdAt.toDate().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}) : '—';
      cellRow(body,[record.name,record.date,record.status,time]);
    }
    if (!records.length) cellRow(body,['No records yet','—','—','—']);
    message('recordCount', records.length);
  }
  async function loadRecords() {
    const snap = await workspace.ref.collection('attendance').orderBy('createdAt','desc').limit(200).get();
    records = snap.docs.map(d => d.data());
    renderRecords();
  }
  async function loadPeople() {
    const [members, invites] = await Promise.all([
      workspace.ref.collection('members').get(),
      workspace.ref.collection('invites').where('status','==','pending').get()
    ]);
    message('memberCount', members.size);
    const body = $('peopleTable');
    body.replaceChildren();
    for (const d of [...members.docs, ...invites.docs]) {
      const v = d.data();
      cellRow(body,[v.name || v.email,roleLabel(v.role),v.status]);
    }
  }
  function preferences() { return Object.assign({}, defaults, workspace.data.preferences || {}); }
  function renderWorkspace() {
    const p = preferences();
    message('workspaceKind',personal() ? 'PERSONAL WORKSPACE' : 'ORGANIZATION WORKSPACE');
    message('orgName',workspace.data.name);
    message('orgMeta',personal() ? 'Your individual attendance' : workspace.data.type);
    message('role',roleLabel(member.role));
    message('roleMetric',personal() ? 'Personal' : 'Organization');
    message('attendanceHint',ownRecord() ? 'Record your daily attendance.' : 'Record attendance for a person in your organization.');
    show('peopleTab',!personal());
    show('memberMetric',!personal());
    show('personLabel',!ownRecord());
    $('recordStatus').disabled = ownRecord() && !personal();
    show('attendanceForm',!!canRecord());
    show('settingsForm',!!manager());
    show('editTypeLabel',!personal());
    show('inviteForm',!!manager());
    $('recordDate').value = localDate();
    $('recordStatus').value = p.defaultStatus;
    $('editName').value = workspace.data.name;
    $('editType').value = workspace.data.type;
    $('defaultStatus').value = p.defaultStatus;
    $('dayStart').value = p.dayStart;
    $('exportName').value = p.exportName;
    show('app',true);
  }
  async function saveRecord() {
    if (!canRecord()) return;
    const name = ownRecord() ? (user.displayName || user.email) : $('personName').value.trim();
    if (!name) throw Error('Enter a person name.');
    const entry = {name, date:$('recordDate').value, status:ownRecord() && !personal() ? 'Present' : $('recordStatus').value,
      createdBy:user.uid, createdAt:firebase.firestore.FieldValue.serverTimestamp()};
    const collection = workspace.ref.collection('attendance');
    if (ownRecord()) await collection.doc(user.uid + '_' + entry.date).set(entry);
    else await collection.add(entry);
    message('recordMessage','Record saved.');
    $('personName').value = '';
    await loadRecords();
  }
  async function saveSettings() {
    if (!manager()) return;
    const name = $('editName').value.trim();
    if (name.length < 2) throw Error('Enter a workspace name.');
    const updates = {name, type:personal() ? 'Personal' : $('editType').value,
      preferences:{defaultStatus:$('defaultStatus').value, dayStart:$('dayStart').value, exportName:$('exportName').value.trim() || 'attendance'}};
    await workspace.ref.update(updates);
    Object.assign(workspace.data, updates);
    message('orgName',name);
    $('recordStatus').value = updates.preferences.defaultStatus;
    message('settingsStatus','Settings saved.');
  }
  async function invite() {
    if (!manager()) return;
    const email = $('inviteEmail').value.trim().toLowerCase();
    const role = $('inviteRole').value;
    if (role === 'admin' && member.role !== 'owner') throw Error('Only the owner can invite an admin.');
    const existing = await workspace.ref.collection('invites').where('email','==',email).where('status','==','pending').get();
    if (!existing.empty) throw Error('An invite is already pending.');
    await workspace.ref.collection('invites').add({email,role,institutionName:workspace.data.name,status:'pending',invitedBy:user.uid,createdAt:firebase.firestore.FieldValue.serverTimestamp()});
    message('inviteStatus','Invite created. Share the sign-in instructions with this person.');
    $('inviteEmail').value = '';
    await loadPeople();
  }
  async function acceptInvite(doc) {
    const ref = doc.ref.parent.parent, data = doc.data(), batch = db.batch();
    batch.set(ref.collection('members').doc(user.uid),{uid:user.uid,name:user.displayName || user.email,email:user.email.toLowerCase(),role:data.role,status:'active',invitationId:doc.id,createdAt:firebase.firestore.FieldValue.serverTimestamp()});
    batch.update(doc.ref,{status:'accepted',acceptedUid:user.uid});
    await batch.commit();
    location.href = 'workspace.html?institution=' + encodeURIComponent(ref.id);
  }
  async function showInvites() {
    const host = $('inviteList');
    host.replaceChildren();
    const snap = await db.collectionGroup('invites').where('email','==',user.email.toLowerCase()).where('status','==','pending').get();
    if (snap.empty) { host.textContent = 'No pending invitations.'; return; }
    for (const doc of snap.docs) {
      const b = document.createElement('button');
      b.className = 'btn outline';
      b.textContent = 'Accept ' + doc.data().institutionName;
      b.onclick = () => acceptInvite(doc).catch(e => { host.textContent = e.message; });
      host.append(b);
    }
  }
  function exportCsv() {
    const quote = v => '"' + String(v || '').replace(/"/g,'""') + '"';
    const csv = [['Person','Date','Status'], ...records.map(r => [r.name,r.date,r.status])].map(row => row.map(quote).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const a = document.createElement('a');
    a.href = url;
    a.download = preferences().exportName.replace(/[^a-zA-Z0-9_-]/g,'_') + '.csv';
    a.click();
    URL.revokeObjectURL(url);
  }
  async function start() {
    const items = await listWorkspaces();
    const wanted = params.get('institution');
    const selected = wanted ? items.find(x => x.id === wanted) : null;
    if (!selected) { renderChooser(items); return; }
    workspace = selected;
    member = selected.member;
    renderWorkspace();
    try { await loadRecords(); } catch (e) { reportError('recordMessage',e); }
    if (!personal()) {
      try { await loadPeople(); } catch (e) { reportError('inviteStatus',e); }
    }
  }
  try {
    if (!config.apiKey) throw Error('Firebase configuration is missing.');
    const app = firebase.apps.find(x => x.name === 'campusflow-saas') || firebase.initializeApp(config,'campusflow-saas');
    auth = app.auth();
    db = app.firestore();
    $('signIn').onclick = () => auth.signInWithPopup(new firebase.auth.GoogleAuthProvider()).catch(e => { $('signedOut').querySelector('p').textContent = e.message; });
    $('logoutBtn').onclick = () => auth.signOut().then(() => location.href = 'index.html');
    $('personalBtn').onclick = () => openCreate('personal');
    $('orgBtn').onclick = () => openCreate('organization');
    $('closeModal').onclick = () => show('createModal',false);
    $('createForm').onsubmit = e => { e.preventDefault(); createWorkspace().catch(x => reportError('createStatus',x)); };
    $('checkInvites').onclick = () => showInvites().catch(e => { $('inviteList').textContent = e.message; });
    $('switchWorkspace').onclick = () => location.href = 'workspace.html';
    document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => tab(b.dataset.tab));
    $('openAttendance').onclick = () => tab('attendance');
    $('attendanceForm').onsubmit = e => { e.preventDefault(); saveRecord().catch(x => reportError('recordMessage',x)); };
    $('settingsForm').onsubmit = e => { e.preventDefault(); saveSettings().catch(x => reportError('settingsStatus',x)); };
    $('inviteForm').onsubmit = e => { e.preventDefault(); invite().catch(x => reportError('inviteStatus',x)); };
    $('exportRecords').onclick = exportCsv;
    auth.onAuthStateChanged(async u => {
      user = u;
      show('loading',false);
      show('logoutBtn',!!u);
      if (!u) { show('signedOut',true); return; }
      show('signedOut',false);
      message('userLabel',u.displayName || u.email);
      try { await start(); } catch (e) {
        show('signedOut',true);
        $('signedOut').querySelector('h1').textContent = 'Workspace unavailable';
        $('signedOut').querySelector('p').textContent = e.message;
      }
    });
  } catch (e) {
    show('loading',false);
    show('signedOut',true);
    $('signedOut').querySelector('p').textContent = e.message;
  }
})();