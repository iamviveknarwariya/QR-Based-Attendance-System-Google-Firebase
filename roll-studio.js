(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const key = 'taproll-studio-preview-v1';
  const statuses = ['Present', 'Late', 'Absent', 'Excused'];
  const today = () => {
    const d = new Date();
    return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
  };
  const id = () => Date.now().toString(36) + Math.random().toString(36).slice(2,9);
  let data = {sessions: []}, selected = '', current = 'overview', checkin = null;
  try {
    const saved = JSON.parse(localStorage.getItem(key) || 'null');
    if (saved && Array.isArray(saved.sessions)) data = saved;
  } catch (_) { /* Start with an empty workspace if storage is unavailable. */ }
  function notify(text) {
    $('message').textContent = text;
    $('message').classList.add('visible');
    clearTimeout(notify.timer);
    notify.timer = setTimeout(() => $('message').classList.remove('visible'), 4000);
  }
  function save() {
    try { localStorage.setItem(key, JSON.stringify(data)); }
    catch (_) { notify('Browser storage is unavailable. Changes may be lost on reload.'); }
  }
  function element(tag, text, className) {
    const el = document.createElement(tag);
    if (text != null) el.textContent = text;
    if (className) el.className = className;
    return el;
  }
  function dateLabel(value) {
    const d = new Date(value + 'T12:00:00');
    return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString(undefined, {month:'short',day:'numeric',year:'numeric'});
  }
  function show(view) {
    current = view;
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === view));
    document.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('selected', b.dataset.view === view));
    $('crumb').textContent = view[0].toUpperCase() + view.slice(1);
    $('newSession').hidden = view === 'checkin';
    if (view === 'overview') renderOverview();
    if (view === 'sessions') renderSessions();
    if (view === 'reports') renderReports();
    window.scrollTo({top:0, behavior:'instant'});
  }
  const find = () => data.sessions.find(s => s.id === selected);
  function allRows() {
    return data.sessions.flatMap(s => (s.records || []).map(r => ({session:s.name, date:s.date, name:r.name, status:r.status})));
  }
  function sessionButton(s) {
    const b = element('button', null, 'session-row');
    b.type = 'button';
    const icon = element('span', '▤', 'session-icon');
    const text = element('span', null, 'row-text');
    text.append(element('b', s.name), element('small', dateLabel(s.date)));
    b.append(icon, text, element('span', (s.records || []).length + ' records', 'pill'), element('span','→','arrow'));
    b.onclick = () => { selected = s.id; show('sessions'); };
    return b;
  }
  function empty(host, title, text, action) {
    const box = element('div', null, 'empty');
    box.append(element('div','＋','empty-icon'), element('b',title), element('p',text));
    if (action) {
      const button = element('button','Create session','button primary');
      button.onclick = openSession;
      box.append(button);
    }
    host.append(box);
  }
  function renderOverview() {
    const rows = allRows(), present = rows.filter(r => r.status === 'Present').length;
    const attended = rows.filter(r => ['Present','Late'].includes(r.status)).length;
    $('totalSessions').textContent = data.sessions.length;
    $('totalPresent').textContent = present;
    $('rate').textContent = rows.length ? Math.round(attended / rows.length * 100) + '%' : '—';
    const host = $('recent');
    host.replaceChildren();
    if (!data.sessions.length) empty(host, 'No sessions yet', 'Create a session to start recording attendance.', true);
    else data.sessions.slice(0,5).forEach(s => host.append(sessionButton(s)));
  }
  function renderSessions() {
    const host = $('sessionList'), q = $('sessionSearch').value.trim().toLowerCase();
    host.replaceChildren();
    const matches = data.sessions.filter(s => s.name.toLowerCase().includes(q));
    if (!matches.length) empty(host, q ? 'No matching sessions' : 'No sessions yet', q ? 'Try a different search.' : 'Create your first session.', !q);
    else matches.forEach(s => host.append(sessionButton(s)));
    const s = find();
    $('sessionDetail').hidden = !s;
    if (s) {
      $('detailTitle').textContent = s.name;
      $('detailDate').textContent = dateLabel(s.date);
      renderDetail(s);
    }
  }
  function renderDetail(s) {
    const body = $('detailRows');
    body.replaceChildren();
    (s.records || []).forEach(r => {
      const tr = element('tr'), name = element('td',r.name), cell = element('td'), select = element('select');
      select.setAttribute('aria-label','Attendance status for ' + r.name);
      statuses.forEach(status => { const o = element('option',status); o.value=status; select.append(o); });
      select.value = r.status;
      select.onchange = () => { r.status=select.value; save(); renderOverview(); };
      cell.append(select); tr.append(name,cell); body.append(tr);
    });
    if (!s.records.length) {
      const tr = element('tr'), td = element('td','No attendance records yet.');
      td.colSpan=2; tr.append(td); body.append(tr);
    }
  }
  function renderReports() {
    const filter = $('reportFilter'), previous = filter.value;
    filter.replaceChildren();
    const all = element('option','All sessions'); all.value=''; filter.append(all);
    data.sessions.forEach(s => { const opt=element('option',s.name + ' · ' + dateLabel(s.date)); opt.value=s.id; filter.append(opt); });
    filter.value = data.sessions.some(s => s.id === previous) ? previous : '';
    renderReportRows();
  }
  function reportRows() {
    const chosen = $('reportFilter').value;
    return data.sessions.filter(s => !chosen || s.id === chosen).flatMap(s => (s.records || []).map(r => [s.name,s.date,r.name,r.status]));
  }
  function renderReportRows() {
    const body = $('reportRows'), rows = reportRows();
    body.replaceChildren();
    rows.forEach(values => {
      const tr = element('tr'); values.forEach(v => tr.append(element('td',v))); body.append(tr);
    });
    if (!rows.length) { const tr=element('tr'),td=element('td','No records to report.');td.colSpan=4;tr.append(td);body.append(tr); }
  }
  function openSession() {
    $('sessionForm').reset();
    $('sessionDate').value = today();
    $('sessionDialog').showModal();
    $('sessionName').focus();
  }
  function addRecord(s, name) {
    name = name.trim();
    if (!name || name.length > 100) throw Error('Enter a name of up to 100 characters.');
    if (s.records.some(r => r.name.toLowerCase() === name.toLowerCase())) throw Error('This person already has a record.');
    s.records.push({name,status:'Present'});
    save();
    renderSessions();
  }
  function checkinUrl(s) {
    const url = new URL(location.href);
    url.hash = 'checkin=' + encodeURIComponent(JSON.stringify({id:s.id,name:s.name,date:s.date}));
    return url.href;
  }
  async function copy(value, field) {
    try { await navigator.clipboard.writeText(value); notify('Copied to clipboard.'); }
    catch (_) { field.focus(); field.select(); notify('Select and copy the text.'); }
  }
  function openQr() {
    const s = find(); if (!s) return;
    const url = checkinUrl(s);
    $('checkinLink').value = url;
    const host = $('qrCode'); host.replaceChildren();
    try {
      if (typeof qrcode !== 'function') throw Error('QR library unavailable');
      const qr = qrcode(0,'M'); qr.addData(url); qr.make();
      const img = element('img'); img.alt='QR code for this session'; img.src=qr.createDataURL(5,8); host.append(img);
    } catch (_) { host.append(element('p','QR image unavailable. Share the link below.')); }
    $('qrDialog').showModal();
  }
  function exportCsv() {
    const quote = value => '"' + String(value).replace(/"/g,'""') + '"';
    const csv = [['Session','Date','Person','Status'], ...reportRows()].map(row => row.map(quote).join(',')).join('\r\n');
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const a=element('a');a.href=url;a.download='taproll-attendance.csv';a.click();
    setTimeout(() => URL.revokeObjectURL(url),1000);
  }
  document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click',e => {
    e.preventDefault(); if (b.dataset.view === 'sessions') selected=''; show(b.dataset.view);
  }));
  document.querySelectorAll('[data-close]').forEach(b => b.onclick=() => $(b.dataset.close).close());
  $('newSession').onclick = openSession;
  $('sessionForm').onsubmit = e => {
    e.preventDefault();
    const name=$('sessionName').value.trim(), date=$('sessionDate').value;
    if (!name || !date) return;
    const s={id:id(),name,date,records:[]};
    data.sessions.unshift(s);selected=s.id;save();$('sessionDialog').close();show('sessions');notify('Session created.');
  };
  $('sessionSearch').oninput=renderSessions;
  $('addPerson').onsubmit=e => {
    e.preventDefault();const s=find();if (!s) return;
    try { addRecord(s,$('person').value);$('person').value='';notify('Record added.'); } catch (err) { notify(err.message); }
  };
  $('showQr').onclick=openQr;
  $('copyLink').onclick=() => copy($('checkinLink').value,$('checkinLink'));
  $('importForm').onsubmit=e => {
    e.preventDefault();const s=find();if (!s) return;
    try {
      const raw=$('receipt').value.trim();
      if (!raw.startsWith('TR1:')) throw Error('Invalid receipt.');
      const receipt=JSON.parse(decodeURIComponent(raw.slice(4)));
      if (receipt.id !== s.id) throw Error('This receipt belongs to another session.');
      addRecord(s, String(receipt.name || ''));$('receipt').value='';notify('Receipt imported.');
    } catch (err) { notify(err.message || 'Invalid receipt.'); }
  };
  $('reportFilter').onchange=renderReportRows;
  $('exportCsv').onclick=exportCsv;
  $('printReport').onclick=() => window.print();
  $('checkinForm').onsubmit=e => {
    e.preventDefault();const name=$('checkinName').value.trim();if (!name || !checkin) return;
    $('receiptCode').value='TR1:' + encodeURIComponent(JSON.stringify({id:checkin.id,name}));
    $('receiptResult').hidden=false;
  };
  $('copyReceipt').onclick=() => copy($('receiptCode').value,$('receiptCode'));
  try {
    if (location.hash.startsWith('#checkin=')) {
      const candidate=JSON.parse(decodeURIComponent(location.hash.slice(9)));
      if (typeof candidate.id !== 'string' || typeof candidate.name !== 'string' || typeof candidate.date !== 'string') throw Error('Invalid session link.');
      checkin=candidate;
      $('checkinTitle').textContent='Check in to ' + checkin.name;
      $('checkinDate').textContent=dateLabel(checkin.date);
      show('checkin');
    } else show('overview');
  } catch (_) { show('overview');notify('The session link could not be read.'); }
})();