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
  let database = null;
  async function loadWorkspace() {
    try {
      database = await new Promise((resolve,reject) => {
        const request = indexedDB.open('taproll-studio', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('workspace');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
        request.onblocked = () => reject(Error('Storage is blocked.'));
      });
      const saved = await new Promise((resolve,reject) => {
        const request = database.transaction('workspace','readonly').objectStore('workspace').get('data');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      if (saved && Array.isArray(saved.sessions)) data=saved;
    } catch (_) { database=null; }
    try {
      const saved=JSON.parse(localStorage.getItem(key) || 'null');
      if (saved && Array.isArray(saved.sessions) && (!database || (saved.updatedAt || 0) > (data.updatedAt || 0))) data=saved;
    } catch (_) { /* Start with an empty workspace. */ }
  }
  function notify(text) {
    $('message').textContent = text;
    $('message').classList.add('visible');
    clearTimeout(notify.timer);
    notify.timer = setTimeout(() => $('message').classList.remove('visible'), 4000);
  }
  function save() {
    data.updatedAt=Date.now();
    const snapshot=JSON.stringify(data);
    const fallback=() => {
      try { localStorage.setItem(key,snapshot); }
      catch (_) { notify('Browser storage is unavailable. Changes may be lost on reload.'); }
    };
    if (!database) { fallback(); return; }
    try {
      const tx=database.transaction('workspace','readwrite');
      tx.objectStore('workspace').put(JSON.parse(snapshot),'data');
      tx.onerror=() => { database=null; fallback(); };
      tx.onabort=() => { database=null; fallback(); };
    } catch (_) { database=null; fallback(); }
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
    text.append(element('b', s.name), element('small', (s.course || s.name) + ' · ' + dateLabel(s.date)));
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
  function renderTrend() {
    const host=$('attendanceTrend');
    host.replaceChildren();
    const sessions=[...data.sessions].sort((a,b) => a.date.localeCompare(b.date)).slice(-7);
    if (!sessions.length) {
      host.append(element('p','Create a session to see attendance trends.','trend-empty'));
      return;
    }
    sessions.forEach(s => {
      const records=s.records || [];
      const count=records.filter(r => ['Present','Late'].includes(r.status)).length;
      const rate=records.length ? Math.round(100*count/records.length) : null;
      const row=element('div',null,'trend-row');
      const name=element('span',s.name,'trend-name');
      name.title=s.name;
      const track=element('span',null,'trend-track');
      const fill=element('span',null,'trend-fill');
      fill.style.width=(rate || 0)+'%';
      track.setAttribute('aria-hidden','true');
      track.append(fill);
      row.append(name,track,element('b',rate === null ? '—' : rate+'%','trend-value'));
      row.setAttribute('aria-label',s.name+', '+(rate === null ? 'no records' : rate+' percent attendance'));
      host.append(row);
    });
  }
  function renderOverview() {
    const rows = allRows(), present = rows.filter(r => r.status === 'Present').length;
    const attended = rows.filter(r => ['Present','Late'].includes(r.status)).length;
    $('totalSessions').textContent = data.sessions.length;
    $('totalPresent').textContent = present;
    $('rate').textContent = rows.length ? Math.round(attended / rows.length * 100) + '%' : '—';
    renderTrend();
    const host = $('recent');
    host.replaceChildren();
    if (!data.sessions.length) empty(host, 'No sessions yet', 'Create a session to start recording attendance.', true);
    else data.sessions.slice(0,5).forEach(s => host.append(sessionButton(s)));
  }
  function renderSessions() {
    const host = $('sessionList'), q = $('sessionSearch').value.trim().toLowerCase();
    host.replaceChildren();
    const matches = data.sessions.filter(s => [s.name,s.course,s.lecturer,s.department].filter(Boolean).join(' ').toLowerCase().includes(q));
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
    for (const [field, control, label] of [['department','departmentFilter','All departments'],['course','courseFilter','All courses'],['lecturer','lecturerFilter','All lecturers']]) {
      const select=$(control), old=select.value;
      select.replaceChildren();
      const opt=element('option',label); opt.value=''; select.append(opt);
      [...new Set(data.sessions.map(s => s[field]).filter(Boolean))].sort().forEach(value => {
        const item=element('option',value); item.value=value; select.append(item);
      });
      select.value=[...select.options].some(o => o.value===old) ? old : '';
    }
    renderReportRows();
  }
  function filteredSessions() {
    const session=$('reportFilter').value, course=$('courseFilter').value, lecturer=$('lecturerFilter').value, department=$('departmentFilter').value;
    return data.sessions.filter(s => (!session || s.id===session) && (!course || s.course===course) && (!lecturer || s.lecturer===lecturer) && (!department || s.department===department));
  }
  function reportRows() {
    return filteredSessions().flatMap(s => (s.records || []).map(r => [s.course || s.name,s.lecturer || '—',s.department || '—',s.name,s.date,r.name,r.status]));
  }
  function renderAnalytics() {
    const body=$('analyticsRows'), groups=new Map();
    body.replaceChildren();
    filteredSessions().forEach(s => {
      const name=s.lecturer || 'Unassigned', group=groups.get(name) || {sessions:0,records:0,attended:0};
      group.sessions++; group.records+=(s.records || []).length;
      group.attended+=(s.records || []).filter(r => ['Present','Late'].includes(r.status)).length;
      groups.set(name,group);
    });
    for (const [name,g] of groups) {
      const tr=element('tr');
      [name,g.sessions,g.records,g.records ? Math.round(100*g.attended/g.records)+'%' : '—'].forEach(v => tr.append(element('td',v)));
      body.append(tr);
    }
    if (!groups.size) { const tr=element('tr'),td=element('td','No sessions to summarize.');td.colSpan=4;tr.append(td);body.append(tr); }
  }
  function renderReportRows() {
    const body = $('reportRows'), rows = reportRows();
    body.replaceChildren();
    rows.forEach(values => {
      const tr = element('tr'); values.forEach(v => tr.append(element('td',v))); body.append(tr);
    });
    if (!rows.length) { const tr=element('tr'),td=element('td','No records to report.');td.colSpan=7;tr.append(td);body.append(tr); }
    renderAnalytics();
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
  function crc32(bytes) {
    let crc=0xffffffff;
    for (const b of bytes) {
      crc ^= b;
      for (let i=0;i<8;i++) crc=(crc>>>1)^((crc&1)?0xedb88320:0);
    }
    return (crc^0xffffffff)>>>0;
  }
  function zipFiles(files) {
    const encoder=new TextEncoder(), parts=[], central=[];
    let offset=0, centralSize=0;
    const header=() => {
      const bytes=[];
      return {u16(v){bytes.push(v&255,(v>>>8)&255);},u32(v){bytes.push(v&255,(v>>>8)&255,(v>>>16)&255,(v>>>24)&255);},bytes(){return Uint8Array.from(bytes);}};
    };
    for (const [path,content] of Object.entries(files)) {
      const name=encoder.encode(path), body=encoder.encode(content), crc=crc32(body);
      const h=header();
      h.u32(0x04034b50);h.u16(20);h.u16(0x800);h.u16(0);h.u16(0);h.u16(33);
      h.u32(crc);h.u32(body.length);h.u32(body.length);h.u16(name.length);h.u16(0);
      const local=h.bytes(); parts.push(local,name,body);
      const c=header();
      c.u32(0x02014b50);c.u16(20);c.u16(20);c.u16(0x800);c.u16(0);c.u16(0);c.u16(33);
      c.u32(crc);c.u32(body.length);c.u32(body.length);c.u16(name.length);c.u16(0);c.u16(0);
      c.u16(0);c.u16(0);c.u32(0);c.u32(offset);
      const dir=c.bytes();central.push(dir,name);centralSize+=dir.length+name.length;
      offset+=local.length+name.length+body.length;
    }
    const end=header(), count=Object.keys(files).length;
    end.u32(0x06054b50);end.u16(0);end.u16(0);end.u16(count);end.u16(count);
    end.u32(centralSize);end.u32(offset);end.u16(0);
    return new Blob([...parts,...central,end.bytes()],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  }
  function makeWorkbook(rows) {
    const escapeXml=value => String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    const sheet=rows.map((row,i) => '<row r="'+(i+1)+'">'+row.map((v,j) => {
      const ref=String.fromCharCode(65+j)+(i+1);
      return '<c r="'+ref+'" t="inlineStr"><is><t xml:space="preserve">'+escapeXml(v)+'</t></is></c>';
    }).join('')+'</row>').join('');
    return zipFiles({
      '[Content_Types].xml':'<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
      '_rels/.rels':'<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
      'xl/workbook.xml':'<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Attendance" sheetId="1" r:id="rId1"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels':'<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
      'xl/worksheets/sheet1.xml':'<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'+sheet+'</sheetData></worksheet>'
    });
  }
  function exportExcel() {
    const url=URL.createObjectURL(makeWorkbook([reportHeaders(),...reportRows()]));
    const a=element('a');a.href=url;a.download='taproll-attendance.xlsx';a.click();
    setTimeout(() => URL.revokeObjectURL(url),1000);
  }
  const reportHeaders = () => ['Course','Lecturer','Department','Session','Date','Person','Status'];
  function exportCsv() {
    const quote = value => '"' + String(value).replace(/"/g,'""') + '"';
    const csv = [reportHeaders(), ...reportRows()].map(row => row.map(quote).join(',')).join('\r\n');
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
    const s={id:id(),name,date,course:$('courseName').value.trim() || name,lecturer:$('lecturerName').value.trim(),department:$('departmentName').value.trim(),records:[]};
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
  ['reportFilter','courseFilter','lecturerFilter','departmentFilter'].forEach(id => $(id).onchange=renderReportRows);
  $('exportCsv').onclick=exportCsv;
  $('exportXlsx').onclick=exportExcel;
  $('printReport').onclick=() => window.print();
  $('checkinForm').onsubmit=e => {
    e.preventDefault();const name=$('checkinName').value.trim();if (!name || !checkin) return;
    $('receiptCode').value='TR1:' + encodeURIComponent(JSON.stringify({id:checkin.id,name}));
    $('receiptResult').hidden=false;
  };
  $('copyReceipt').onclick=() => copy($('receiptCode').value,$('receiptCode'));
  async function boot() {
    await loadWorkspace();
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
    finally { document.body.inert=false; }
  }
  boot();
})();