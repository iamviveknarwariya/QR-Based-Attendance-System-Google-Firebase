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
  let snapshotDay='';
  function storeDailySnapshot(snapshot) {
    const day=today();
    if (snapshotDay===day) return;
    if (database) {
      try {
        const tx=database.transaction('workspace','readwrite'), store=tx.objectStore('workspace');
        const request=store.get('daily-backup');
        request.onsuccess=() => {
          if (!request.result || request.result.day!==day) store.put({day,workspace:JSON.parse(snapshot)},'daily-backup');
        };
        tx.oncomplete=() => { snapshotDay=day; };
      } catch (_) { /* The main workspace remains saved. */ }
    } else {
      try {
        const old=JSON.parse(localStorage.getItem(key+'-daily') || 'null');
        if (!old || old.day!==day) localStorage.setItem(key+'-daily',JSON.stringify({day,workspace:JSON.parse(snapshot)}));
        snapshotDay=day;
      } catch (_) {}
    }
  }
  function save(action = "Updated attendance") {
    data.activity=[{action,time:Date.now()},...(data.activity || [])].slice(0,1000);
    data.updatedAt=Date.now();
    const snapshot=JSON.stringify(data);
    const fallback=() => {
      try { localStorage.setItem(key,snapshot); storeDailySnapshot(snapshot); }
      catch (_) { notify('Browser storage is unavailable. Changes may be lost on reload.'); }
    };
    if (!database) { fallback(); return; }
    try {
      const tx=database.transaction('workspace','readwrite');
      tx.objectStore('workspace').put(JSON.parse(snapshot),'data');
      tx.oncomplete=() => storeDailySnapshot(snapshot);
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
    const prefs=data.preferences || {};
    $('workspaceCrumb').textContent=prefs.name || 'Workspace';
    $('workspaceBadge').textContent=prefs.mode ? prefs.mode+' workspace' : 'Free local workspace';
    $('crumb').textContent = ({overview:'Dashboard',sessions:'Attendance',people:'People',reports:'Reports',settings:'Settings',checkin:'Check-in'})[view] || view;
    $('newSession').hidden = view === 'checkin';
    if (view === 'overview') renderOverview();
    if (view === 'sessions') renderSessions();
    if (view === 'reports') renderReports();
    if (view === 'people') renderPeople();
    if (view === 'settings') renderSettings();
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
    b.onclick = () => { if (current!=='sessions') $('sessionScope').value=s.archived ? 'archived' : 'all'; selected=s.id; show('sessions'); };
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
    $('quickGuide').open=!data.sessions.length;
    const live=data.sessions.filter(s => s.state==='live' && !s.archived);
    $('liveCard').hidden=!live.length;
    $('liveList').replaceChildren(...live.map(sessionButton));
    const host = $('recent');
    host.replaceChildren();
    if (!data.sessions.length) empty(host, 'No sessions yet', 'Create a session to start recording attendance.', true);
    else data.sessions.slice(0,5).forEach(s => host.append(sessionButton(s)));
  }
  function renderSessions() {
    const host = $('sessionList'), q = $('sessionSearch').value.trim().toLowerCase();
    host.replaceChildren();
    const scope=$('sessionScope').value || 'all';
    const matches=data.sessions.filter(s => {
      const visible=scope==='archived' ? s.archived : !s.archived &&
        (scope==='today' ? s.date===today() : scope==='live' ? s.state==='live' : scope==='upcoming' ? s.date>today() : true);
      return visible && [s.name,s.course,s.lecturer,s.department].filter(Boolean).join(' ').toLowerCase().includes(q);
    });
    if (!matches.length) empty(host, q ? 'No matching sessions' : 'No sessions yet', q ? 'Try a different search.' : 'Create your first session.', !q);
    else matches.forEach(s => host.append(sessionButton(s)));
    const s = find();
    $('sessionDetail').hidden = !s;
    if (s) {
      $('detailTitle').textContent = s.name;
      $('sessionState').textContent=s.state==='live' ? 'End session' : s.state==='ended' ? 'Restart session' : 'Start session';
      $('sessionState').hidden=Boolean(s.archived);
      $('archiveSession').textContent=s.archived ? 'Restore session' : 'Archive';
      $('detailDate').textContent = dateLabel(s.date)+(s.time ? ' · '+s.time : '');
      renderDetail(s);
    }
  }
  function renderDetail(s) {
    const body=$('detailRows'); body.replaceChildren();
    (s.records || []).forEach(r => {
      const tr=element('tr'), name=element('td',r.name+(r.number ? ' · '+r.number : '')), cell=element('td'), select=element('select');
      select.setAttribute('aria-label','Attendance status for '+r.name);
      statuses.forEach(status => { const o=element('option',status); o.value=status; select.append(o); });
      select.value=r.status;
      select.onchange=() => { r.status=select.value; save('Corrected attendance status'); renderOverview(); };
      cell.append(select);
      const actions=element('td',null,'row-actions');
      const edit=element('button','Edit','text-button'); edit.onclick=() => openEditor(r,'record');
      const remove=element('button','Remove','text-button'); remove.onclick=() => {
        if (!confirm('Remove this attendance record?')) return;
        s.records=s.records.filter(item => item!==r); save('Removed attendance record'); renderDetail(s); renderOverview();
      };
      actions.append(edit,remove); tr.append(name,cell,actions); body.append(tr);
    });
    if (!s.records.length) { const tr=element('tr'), td=element('td','No attendance records yet.'); td.colSpan=3; tr.append(td); body.append(tr); }
  }
  function renderReports() {
    const filter = $('reportFilter'), previous = filter.value;
    filter.replaceChildren();
    const all = element('option','All sessions'); all.value=''; filter.append(all);
    data.sessions.forEach(s => { const opt=element('option',s.name + ' · ' + dateLabel(s.date)); opt.value=s.id; filter.append(opt); });
    filter.value = data.sessions.some(s => s.id === previous) ? previous : '';
    for (const [field, control, label] of [['department','departmentFilter','All categories'],['course','courseFilter','All courses'],['lecturer','lecturerFilter','All hosts']]) {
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
    const from=$('reportFrom').value, to=$('reportTo').value;
    return data.sessions.filter(s => (!from || s.date>=from) && (!to || s.date<=to) && (!session || s.id===session) && (!course || s.course===course) && (!lecturer || s.lecturer===lecturer) && (!department || s.department===department));
  }
  function reportEntries() {
    const status=$('statusFilter').value;
    return filteredSessions().flatMap(s => (s.records || []).filter(r => !status || r.status===status).map(r => ({s,r})));
  }
  function reportRows() {
    return reportEntries().map(({s,r}) => [s.course || s.name,s.lecturer || '—',s.department || '—',s.name,s.date,r.name,r.number || '',r.status]);
  }
  function exportTable() {
    const rows=reportRows();
    return $('exportLayout').value==='simple'
      ? [['Name','ID','Status'],...rows.map(r => [r[5],r[6],r[7]])]
      : [['Group','Host','Category','Session','Date','Name','ID','Status'],...rows];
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
    const body=$('reportRows'), rows=reportRows(), entries=reportEntries();
    body.replaceChildren();
    rows.forEach((values,i) => {
      const tr=element('tr'); values.forEach(v => tr.append(element('td',v)));
      const cell=element('td'), edit=element('button','Edit','text-button');
      edit.onclick=() => openEditor(entries[i].r,'record');
      cell.append(edit); tr.append(cell); body.append(tr);
    });
    if (!rows.length) { const tr=element('tr'),td=element('td','No records to report.');td.colSpan=9;tr.append(td);body.append(tr); }
    renderAnalytics();
  }
  function openSession() {
    fillSuggestions();
    $('sessionForm').reset();
    const prefs=data.preferences || {};
    $('courseName').value=prefs.group || '';
    $('lecturerName').value=prefs.host || '';
    $('departmentName').value=prefs.category || '';
    $('sessionTime').value=prefs.time || '';
    $('sessionDate').value = today();
    $('sessionDialog').showModal();
    $('sessionName').focus();
  }
  function addRecord(s, name) {
    name = name.trim();
    if (!name || name.length > 100) throw Error('Enter a name of up to 100 characters.');
    if (s.records.some(r => r.name.toLowerCase() === name.toLowerCase())) throw Error('This person already has a record.');
    s.records.push({name,status:(data.preferences || {}).status || 'Present'});
    save('Added attendance record');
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
    const url=URL.createObjectURL(makeWorkbook(exportTable()));
    const a=element('a');a.href=url;a.download='taproll-attendance.xlsx';a.click();
    setTimeout(() => URL.revokeObjectURL(url),1000);
  }
  function exportCsv() {
    const quote = value => '"' + String(value).replace(/"/g,'""') + '"';
    const csv = exportTable().map(row => row.map(quote).join(',')).join('\r\n');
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
    const s={id:id(),name,date,time:$('sessionTime').value || '',course:$('courseName').value.trim() || name,lecturer:$('lecturerName').value.trim(),department:$('departmentName').value.trim(),records:[]};
    const repeats=[1,4,8].includes(Number($('sessionRepeat').value)) ? Number($('sessionRepeat').value) : 1;
    const series=[s];
    for (let i=1;i<repeats;i++) {
      const d=new Date(date+'T12:00:00'); d.setDate(d.getDate()+7*i);
      const next=[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
      series.push({...s,id:id(),date:next,records:[]});
    }
    data.sessions.unshift(...series);$('sessionScope').value='all';selected=s.id;save('Created session');$('sessionDialog').close();show('sessions');notify(repeats===1 ? 'Session created.' : repeats+' weekly sessions created.');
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
  ['reportFilter','courseFilter','lecturerFilter','departmentFilter','reportFrom','reportTo','statusFilter'].forEach(id => $(id).onchange=renderReportRows);
  $('exportCsv').onclick=exportCsv;
  $('exportXlsx').onclick=exportExcel;
  $('printReport').onclick=() => window.print();
  $('checkinForm').onsubmit=e => {
    e.preventDefault();const name=$('checkinName').value.trim();if (!name || !checkin) return;
    $('receiptCode').value='TR1:' + encodeURIComponent(JSON.stringify({id:checkin.id,name}));
    $('receiptResult').hidden=false;
  };
  $('copyReceipt').onclick=() => copy($('receiptCode').value,$('receiptCode'));
  function renderPeople() {
    const host=$('peopleList'), query=$('peopleSearch').value.trim().toLowerCase();
    const people=(data.people || []).filter(p => [p.name,p.group,p.number].filter(Boolean).join(' ').toLowerCase().includes(query));
    host.replaceChildren();
    if (!people.length) { empty(host,query ? 'No matching people' : 'No people yet',query ? 'Try a different search.' : 'Add people to reuse them in sessions.',false); return; }
    people.forEach(person => {
      const row=element('div',null,'session-row'), info=element('span',null,'row-text');
      info.append(element('b',person.name),element('small',[person.group || 'No group',person.number].filter(Boolean).join(' · ')));
      const edit=element('button','Edit','text-button'); edit.onclick=() => openEditor(person,'person');
      const remove=element('button','Remove','text-button');
      remove.onclick=() => {
        if (!confirm('Remove this person from the reusable roster? Existing attendance stays unchanged.')) return;
        data.people=data.people.filter(p => p.id!==person.id);
        save('Removed roster entry'); renderPeople();
      };
      row.append(info,edit,remove); host.append(row);
    });
  }
  function renderSettings() {
    fillSuggestions(); renderDirectory();
    const prefs=data.preferences || {};
    $('workspaceMode').value=prefs.mode || 'Personal';
    $('workspaceName').value=prefs.name || '';
    $('defaultGroup').value=prefs.group || '';
    $('defaultHost').value=prefs.host || '';
    $('defaultCategory').value=prefs.category || '';
    $('defaultStatus').value=prefs.status || 'Present';
    $('defaultTime').value=prefs.time || '';
    const host=$('activityList'); host.replaceChildren();
    const activity=data.activity || [];
    if (!activity.length) host.append(element('p','No activity recorded yet.'));
    activity.slice(0,100).forEach(item => {
      const row=element('div',null,'activity-row');
      row.append(element('b',item.action),element('small',new Date(item.time).toLocaleString()));
      host.append(row);
    });
    updateStorageInfo();
  }
  async function updateStorageInfo() {
    const host=$('storageInfo');
    if (!navigator.storage) { host.textContent='Storage status is unavailable in this browser.'; return; }
    try {
      const persisted=await navigator.storage.persisted();
      const estimate=await navigator.storage.estimate();
      const mb=((estimate.usage || 0)/1048576).toFixed(1);
      host.textContent=(persisted ? 'Persistent storage granted' : 'Browser-managed storage')+' · '+mb+' MB used by this site';
    } catch (_) { host.textContent='Storage status is unavailable in this browser.'; }
  }
  $('peopleForm').onsubmit=e => {
    e.preventDefault();
    const name=$('rosterName').value.trim(), group=$('rosterGroup').value.trim();
    if (!name) return;
    data.people=data.people || [];
    if (data.people.some(p => p.name.toLowerCase()===name.toLowerCase() && p.group.toLowerCase()===group.toLowerCase())) {
      notify('This person is already in that group.'); return;
    }
    data.people.push({id:id(),name,group,number:$('rosterNumber').value.trim()}); save('Added roster entry'); $('peopleForm').reset(); renderPeople();
  };
  $('addRoster').onclick=() => {
    const s=find(); if (!s) return;
    const group=(s.course || '').toLowerCase();
    const people=(data.people || []).filter(p => !p.group || p.group.toLowerCase()===group);
    let added=0;
    people.forEach(p => {
      if (!s.records.some(r => r.name.toLowerCase()===p.name.toLowerCase())) {
        s.records.push({name:p.name,number:p.number || '',status:(data.preferences || {}).status || 'Present'}); added++;
      }
    });
    if (added) { save('Added roster to session'); renderDetail(s); }
    notify(added ? added+' records added.' : 'No new matching roster entries. Add people under People first.');
  };
  $('archiveSession').onclick=() => {
    const s=find(); if (!s) return;
    s.archived=!s.archived;
    save(s.archived ? 'Archived session' : 'Restored session');
    if (s.archived) { selected=''; $('sessionScope').value='archived'; } else { $('sessionScope').value='all'; }
    renderSessions(); notify(s.archived ? 'Session archived. Find it under Attendance → Archived.' : 'Session restored.');
  };
  $('preferencesForm').onsubmit=e => {
    e.preventDefault();
    data.preferences={mode:$('workspaceMode').value,name:$('workspaceName').value.trim(),
      group:$('defaultGroup').value.trim(),host:$('defaultHost').value.trim(),
      category:$('defaultCategory').value.trim(),time:$('defaultTime').value,status:$('defaultStatus').value};
    save('Updated workspace settings'); show('settings'); notify('Settings saved.');
  };
  $('persistStorage').onclick=async () => {
    try {
      const granted=await navigator.storage.persist();
      notify(granted ? 'Persistent storage granted.' : 'Browser did not grant persistent storage. Keep a backup.');
    } catch (_) { notify('Persistent storage is unavailable in this browser.'); }
    updateStorageInfo();
  };
  $('backupExport').onclick=() => {
    const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob), a=element('a');
    a.href=url; a.download='taproll-backup-'+today()+'.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(url),1000);
  };
  $('backupImport').onchange=async e => {
    const file=e.target.files[0]; if (!file) return;
    try {
      const incoming=JSON.parse(await file.text());
      if (!incoming || !Array.isArray(incoming.sessions) || incoming.sessions.some(s =>
        !s || typeof s.id!=='string' || typeof s.name!=='string' || typeof s.date!=='string' ||
        !Array.isArray(s.records) || s.records.some(r => !r || typeof r.name!=='string' || !statuses.includes(r.status)))) {
        throw Error('This is not a valid TapRoll backup.');
      }
      if (!confirm('Merge this backup into your workspace? Existing sessions will be kept.')) return;
      const ids=new Set(data.sessions.map(s => s.id));
      let count=0;
      incoming.sessions.forEach(s => { if (!ids.has(s.id)) { data.sessions.push(s); ids.add(s.id); count++; } });
      data.people=data.people || [];
      if (Array.isArray(incoming.people)) incoming.people.forEach(p => {
        if (p && typeof p.name==='string' && typeof p.group==='string' &&
          !data.people.some(q => q.name.toLowerCase()===p.name.toLowerCase() && q.group.toLowerCase()===p.group.toLowerCase())) {
          data.people.push({id:id(),name:p.name,group:p.group,number:typeof p.number==='string' ? p.number : ''});
        }
      });
      if (!data.preferences && incoming.preferences && typeof incoming.preferences==='object') data.preferences=incoming.preferences;
      save('Imported backup'); renderSettings(); notify(count+' sessions imported.');
    } catch (err) { notify(err.message || 'Could not read backup.'); }
    finally { e.target.value=''; }
  };


  let editTarget=null;
  function openEditor(target, kind) {
    editTarget={target,kind};
    $('editName').value=target.name || '';
    $('editNumber').value=target.number || '';
    $('editGroup').value=target.group || '';
    $('editGroupLabel').hidden=kind!=='person';
    $('editDialog').showModal();
    $('editName').focus();
  }
  $('editForm').onsubmit=e => {
    e.preventDefault();
    if (!editTarget) return;
    const {target,kind}=editTarget, name=$('editName').value.trim();
    if (!name) return;
    const group=$('editGroup').value.trim();
    if (kind==='person' && (data.people || []).some(p => p!==target &&
      p.name.toLowerCase()===name.toLowerCase() && p.group.toLowerCase()===group.toLowerCase())) {
      notify('This person already exists in that group.'); return;
    }
    target.name=name; target.number=$('editNumber').value.trim();
    if (kind==='person') target.group=group;
    save(kind==='person' ? 'Corrected roster details' : 'Corrected attendance details');
    $('editDialog').close(); editTarget=null;
    if (kind==='person') renderPeople(); else { const s=find(); if (s) renderDetail(s); renderOverview(); if (current==='reports') renderReportRows(); }
    notify('Details saved.');
  };
  $('cancelEdit').onclick=() => { $('editDialog').close(); editTarget=null; };
  function fillSuggestions() {
    const directory=data.directory || {};
    for (const [key,field,list] of [['groups','course','groupChoices'],['categories','department','categoryChoices'],['hosts','lecturer','hostChoices']]) {
      const host=$(list); host.replaceChildren();
      const values=new Set([...(directory[key] || []),...data.sessions.map(s => s[field]).filter(Boolean)]);
      if (key==='groups') (data.people || []).forEach(p => { if (p.group) values.add(p.group); });
      [...values].sort().forEach(value => { const option=element('option'); option.value=value; host.append(option); });
    }
  }
  function renderDirectory() {
    const host=$('directoryList'), key=$('directoryType').value;
    host.replaceChildren();
    const values=(data.directory || {})[key] || [];
    if (!values.length) host.append(element('p','No saved entries yet.'));
    values.forEach(value => {
      const row=element('div',null,'session-row'), name=element('span',value,'row-text');
      const remove=element('button','Remove','button secondary');
      remove.onclick=() => {
        data.directory[key]=values.filter(v => v!==value);
        save('Removed directory suggestion'); renderDirectory();
      };
      row.append(name,remove); host.append(row);
    });
    fillSuggestions();
  }
  $('directoryType').onchange=renderDirectory;
  $('directoryForm').onsubmit=e => {
    e.preventDefault();
    const key=$('directoryType').value, value=$('directoryName').value.trim();
    if (!value) return;
    data.directory=data.directory || {};
    const values=data.directory[key] || [];
    if (values.some(v => v.toLowerCase()===value.toLowerCase())) { notify('Already listed.'); return; }
    data.directory[key]=[...values,value]; save('Added directory suggestion');
    $('directoryName').value=''; renderDirectory();
  };
  $('sessionState').onclick=() => {
    const s=find(); if (!s) return;
    s.state=s.state==='live' ? 'ended' : 'live';
    save(s.state==='live' ? 'Started session' : 'Ended session');
    renderSessions(); renderOverview();
    notify(s.state==='live' ? 'Session started.' : 'Session ended. Attendance remains editable.');
  };
  $('peopleSearch').oninput=renderPeople;
  $('guideSession').onclick=openSession;
  $('reportFrom').onchange=renderReportRows;
  $('reportTo').onchange=renderReportRows;
  $('statusFilter').onchange=renderReportRows;
  $('archiveForm').onsubmit=e => {
    e.preventDefault();
    const before=$('archiveBefore').value;
    if (!before) return;
    const matches=data.sessions.filter(s => !s.archived && s.date<before);
    if (!matches.length) { notify('No sessions match that date.'); return; }
    if (!confirm('Archive '+matches.length+' sessions? They can be restored from Sessions.')) return;
    matches.forEach(s => { s.archived=true; if (s.state==='live') s.state='ended'; });
    selected=''; save('Archived older sessions'); $('archiveForm').reset();
    notify(matches.length+' sessions archived.');
  };
  $('dailyBackup').onclick=async () => {
    try {
      let backup;
      if (database) {
        backup=await new Promise((resolve,reject) => {
          const request=database.transaction('workspace','readonly').objectStore('workspace').get('daily-backup');
          request.onsuccess=() => resolve(request.result);
          request.onerror=() => reject(request.error);
        });
      } else backup=JSON.parse(localStorage.getItem(key+'-daily') || 'null');
      if (!backup || !backup.workspace) { notify('No daily snapshot is available yet.'); return; }
      const url=URL.createObjectURL(new Blob([JSON.stringify(backup.workspace,null,2)],{type:'application/json'}));
      const a=element('a'); a.href=url; a.download='taproll-snapshot-'+backup.day+'.json'; a.click();
      setTimeout(() => URL.revokeObjectURL(url),1000);
    } catch (_) { notify('Could not read the daily snapshot.'); }
  };
  function setSettingsPanel(name) {
    document.querySelectorAll('[data-settings-panel]').forEach(button => {
      const active=button.dataset.settingsPanel===name;
      button.classList.toggle('selected',active);
      button.setAttribute('aria-pressed',String(active));
    });
    document.querySelectorAll('[data-settings-content]').forEach(panel => {
      panel.hidden=panel.dataset.settingsContent!==name;
      if (!panel.hidden) panel.open=true;
    });
  }
  document.querySelectorAll('[data-settings-panel]').forEach(button => {
    button.onclick=() => setSettingsPanel(button.dataset.settingsPanel);
  });
  $('sessionScope').onchange=renderSessions;
  $('bulkStatus').onchange=() => {
    const s=find(), status=$('bulkStatus').value;
    $('bulkStatus').value='';
    if (!s || !status || !s.records.length) return;
    if (!confirm('Set all '+s.records.length+' records to '+status+'?')) return;
    s.records.forEach(r => { r.status=status; });
    save('Updated session attendance in bulk'); renderDetail(s); renderOverview(); notify('Attendance updated.');
  };
  $('pasteRosterForm').onsubmit=e => {
    e.preventDefault();
    const text=$('pasteRoster').value;
    function split(line) {
      if (line.includes('\t')) return line.split('\t').map(v => v.trim());
      const parts=[]; let field='', quoted=false;
      for (let i=0;i<line.length;i++) {
        const c=line[i];
        if (c==='"') {
          if (quoted && line[i+1]==='"') { field+='"'; i++; } else quoted=!quoted;
        } else if (c===',' && !quoted) { parts.push(field.trim()); field=''; }
        else field+=c;
      }
      parts.push(field.trim()); return parts;
    }
    const lines=text.split(/\r?\n/).filter(line => line.trim()).map(split);
    if (lines[0] && lines[0][0].toLowerCase()==='name') lines.shift();
    if (!lines.length || lines.some(row => !row[0] || row[0].length>100 || (row[1] || '').length>60 || (row[2] || '').length>100 || row.length>3)) {
      notify('Use one person per line with Name, ID, Group.'); return;
    }
    data.people=data.people || []; let count=0;
    lines.forEach(([name,number='',group='']) => {
      if (!data.people.some(p => p.name.toLowerCase()===name.toLowerCase() && (p.group || '').toLowerCase()===group.toLowerCase())) {
        data.people.push({id:id(),name,number,group}); count++;
      }
    });
    if (count) save('Imported roster entries');
    $('pasteRosterForm').reset(); renderPeople(); notify(count+' people added.');
  };
  $('downloadRoster').onclick=() => {
    const quote=v => '"'+String(v || '').replace(/"/g,'""')+'"';
    const csv=[['Name','ID','Group'],...(data.people || []).map(p => [p.name,p.number,p.group])]
      .map(row => row.map(quote).join(',')).join('\r\n');
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const a=element('a'); a.href=url; a.download='taproll-roster.csv'; a.click();
    setTimeout(() => URL.revokeObjectURL(url),1000);
  };

  async function boot() {
    await loadWorkspace();
    fillSuggestions();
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