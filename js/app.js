(function () {
  'use strict';

  let sync = null;
  const store = Store.create(localStorage, undefined, () => sync?.schedule());
  const $ = (sel, el = document) => el.querySelector(sel);
  const view = $('#view');
  const dialog = $('#dialog');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const today = () => new Date().toLocaleDateString('sv-SE');
  const thaiDate = (d) => new Date(d + 'T00:00').toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' });
  const STATUS = { present: 'มา', leave: 'ลา', absent: 'ขาด' };

  const ui = {
    tab: 'attend',
    subjectId: localStorage.getItem('classcheck.subject'),
    date: today(),
    period: '',
    sessionId: null,
    assignmentId: null,
  };

  // ---------- ตัวช่วย ----------
  function run(fn) {
    try {
      return fn();
    } catch (e) {
      alert(e.name === 'QuotaExceededError' ? 'พื้นที่ในเครื่องเต็ม ข้อมูลล่าสุดยังไม่ถูกบันทึก' : e.message);
    }
  }

  function openDialog(html) {
    dialog.innerHTML = `<form method="dialog">${html}</form>`;
    dialog.showModal();
    return $('form', dialog);
  }

  function on(root, action, fn) {
    root.querySelectorAll(`[data-act="${action}"]`).forEach((el) => el.addEventListener('click', () => run(() => fn(el))));
  }

  const rowHead = (s) => `<span class="no">${s.no ?? '-'}</span><span class="name">${esc(s.name)}</span>`;

  // ---------- โครงหน้า ----------
  function render() {
    const subjects = store.subjects();
    if (!subjects.some((s) => s.id === ui.subjectId)) ui.subjectId = subjects[0]?.id || null;
    $('#subject').innerHTML = subjects.length
      ? subjects.map((s) => `<option value="${s.id}" ${s.id === ui.subjectId ? 'selected' : ''}>${esc(s.name)}</option>`).join('')
      : '<option>ยังไม่มีวิชา</option>';
    showStatus(sync.status());
    document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === ui.tab));

    if (ui.tab === 'settings') return renderSettings();
    if (!ui.subjectId) {
      view.innerHTML = `<div class="empty"><p>เริ่มจากเพิ่มวิชาก่อน</p><button class="btn primary" data-act="new-subject">+ เพิ่มวิชา</button></div>`;
      return on(view, 'new-subject', newSubject);
    }
    ({ attend: renderAttend, score: renderScore, students: renderStudents })[ui.tab]();
  }

  function newSubject() {
    const name = prompt('ชื่อวิชา');
    if (name === null) return;
    ui.subjectId = store.addSubject(name).id;
    localStorage.setItem('classcheck.subject', ui.subjectId);
    render();
  }

  // ---------- เช็คชื่อ ----------
  function renderAttend() {
    const session = store.state.sessions[ui.sessionId];
    if (!session || session.subjectId !== ui.subjectId) return renderAttendStart();

    const list = store.roster(ui.subjectId);
    const count = { present: 0, leave: 0, absent: 0 };
    list.forEach((s) => session.records[s.id] && count[session.records[s.id].status]++);
    const waiting = list.length - count.present - count.leave - count.absent;

    view.innerHTML = `
      <div class="bar">
        <button class="btn" data-act="back">‹ กลับ</button>
        <strong>${thaiDate(session.date)} ${esc(session.period)}</strong>
      </div>
      <div class="stats">
        <div><b>${count.present}</b>มา</div><div><b>${count.leave}</b>ลา</div>
        <div><b>${count.absent}</b>ขาด</div><div><b>${waiting}</b>ยังไม่เช็ค</div>
      </div>
      <button class="btn primary big" data-act="scan">สแกนเช็คชื่อ</button>
      <ul class="list">
        ${list.map((s) => {
          const st = session.records[s.id]?.status;
          return `<li>${rowHead(s)}<span class="seg">${Object.entries(STATUS)
            .map(([k, label]) => `<button data-act="set" data-id="${s.id}" data-status="${k}" class="${st === k ? 'on ' + k : ''}">${label}</button>`)
            .join('')}</span></li>`;
        }).join('')}
      </ul>
      <button class="btn big" data-act="close">${session.closed ? 'ปิดรอบแล้ว · ตั้งคนที่เหลือเป็นขาดอีกครั้ง' : 'ปิดการเช็คชื่อ (ที่เหลือ = ขาด)'}</button>`;

    on(view, 'back', () => { ui.sessionId = null; render(); });
    on(view, 'scan', () => scanAttend(session.id));
    on(view, 'set', (el) => {
      const same = session.records[el.dataset.id]?.status === el.dataset.status;
      store.setAttendance(session.id, el.dataset.id, same ? null : el.dataset.status);
      render();
    });
    on(view, 'close', () => {
      if (!confirm(`ตั้งคนที่ยังไม่เช็ค ${waiting} คน เป็น "ขาด" ?`)) return;
      store.closeSession(session.id);
      render();
    });
  }

  function renderAttendStart() {
    const past = Object.values(store.state.sessions)
      .filter((s) => s.subjectId === ui.subjectId)
      .sort((a, b) => b.date.localeCompare(a.date) || b.period.localeCompare(a.period));
    view.innerHTML = `
      <div class="card">
        <label>วันที่<input type="date" id="date" value="${ui.date}"></label>
        <label>คาบ (ไม่ใส่ก็ได้)<input id="period" value="${esc(ui.period)}" placeholder="เช่น คาบ 2"></label>
        <button class="btn primary big" data-act="open">เริ่มเช็คชื่อ</button>
      </div>
      ${past.length ? '<h3>ย้อนหลัง</h3>' : ''}
      <ul class="list">
        ${past.map((s) => {
          const came = Object.values(s.records).filter((r) => r.status === 'present').length;
          return `<li class="tap" data-act="resume" data-id="${esc(s.id)}"><span class="name">${thaiDate(s.date)} ${esc(s.period)}</span><span>มา ${came} คน${s.closed ? '' : ' · ยังไม่ปิด'}</span></li>`;
        }).join('')}
      </ul>`;
    $('#date').addEventListener('change', (e) => (ui.date = e.target.value));
    $('#period').addEventListener('input', (e) => (ui.period = e.target.value));
    on(view, 'open', () => {
      if (!store.roster(ui.subjectId).length) throw new Error('วิชานี้ยังไม่มีรายชื่อนักเรียน');
      ui.sessionId = store.openSession(ui.subjectId, ui.date || today(), ui.period).id;
      render();
    });
    on(view, 'resume', (el) => { ui.sessionId = el.dataset.id; render(); });
  }

  // ---------- กล้อง ----------
  let scanning = false;

  async function openScanner(onStudent, countText) {
    scanning = true;
    $('#scanner').hidden = false;
    toast('', '');
    $('#count').textContent = countText();
    try {
      await Scanner.start($('#scanner video'), (text) => {
        const id = Store.fromQr(text);
        const s = id && store.student(id);
        if (!s) { Scanner.beep(false); return toast('ไม่รู้จัก QR นี้', 'bad'); }
        run(() => onStudent(s));
        $('#count').textContent = countText();
      });
    } catch (e) {
      closeScanner();
      alert(e.name === 'NotAllowedError' ? 'ยังไม่ได้อนุญาตให้ใช้กล้อง' : e.message);
    }
  }

  function closeScanner() {
    if (!scanning) return;
    scanning = false;
    Scanner.stop();
    $('#scanner').hidden = true;
    render();
  }

  function toast(text, kind) {
    const el = $('#toast');
    el.textContent = text;
    el.className = 'toast ' + kind;
    el.hidden = !text;
  }

  function scanAttend(sessionId) {
    openScanner(
      (s) => {
        const r = store.scanAttendance(sessionId, s.id);
        if (r.result === 'ok') { Scanner.beep(true); toast(`✓ ${s.name}${r.prev ? ` (แก้จาก${STATUS[r.prev]}เป็นมา)` : ''}`, 'good'); }
        else if (r.result === 'duplicate') { Scanner.beep(false); toast(`${s.name} เช็คไปแล้ว`, 'warn'); }
        else { Scanner.beep(false); toast(`${s.name} ไม่ได้อยู่ในวิชานี้`, 'bad'); }
      },
      () => {
        const records = Object.values(store.state.sessions[sessionId].records);
        return `มาแล้ว ${records.filter((r) => r.status === 'present').length} / ${store.roster(ui.subjectId).length} คน`;
      }
    );
  }

  // ---------- เช็คงาน ----------
  const assignmentName = (a) => `ครั้งที่ ${a.seq}${a.title ? ' · ' + a.title : ''}`;

  function renderScore() {
    const all = store.assignments(ui.subjectId);
    const list = store.roster(ui.subjectId);
    const a = store.state.assignments[ui.assignmentId];

    if (!a || a.subjectId !== ui.subjectId) {
      view.innerHTML = `
        <button class="btn primary big" data-act="new">+ งานครั้งใหม่</button>
        <ul class="list">
          ${[...all].reverse().map((x) => `<li class="tap" data-act="pick" data-id="${x.id}"><span class="name">${esc(assignmentName(x))}<small>เต็ม ${x.max}</small></span><span>ส่ง ${list.filter((s) => x.scores[s.id]).length}/${list.length}</span></li>`).join('')}
        </ul>`;
      on(view, 'new', newAssignment);
      return on(view, 'pick', (el) => { ui.assignmentId = el.dataset.id; render(); });
    }

    view.innerHTML = `
      <div class="bar">
        <button class="btn" data-act="back">‹ กลับ</button>
        <strong>${esc(assignmentName(a))} (เต็ม ${a.max})</strong>
      </div>
      <button class="btn primary big" data-act="scan">สแกนให้คะแนน</button>
      <ul class="list">
        ${list.map((s) => `<li class="tap" data-act="edit" data-id="${s.id}">${rowHead(s)}<span class="${a.scores[s.id] ? 'score' : 'muted'}">${a.scores[s.id] ? a.scores[s.id].score : 'ยังไม่ส่ง'}</span></li>`).join('')}
      </ul>`;
    on(view, 'back', () => { ui.assignmentId = null; render(); });
    on(view, 'edit', (el) => askScore(a, store.student(el.dataset.id), render));
    on(view, 'scan', () => openScanner(
      (s) => {
        if (!(s.id in store.state.enrollments[a.subjectId])) { Scanner.beep(false); return toast(`${s.name} ไม่ได้อยู่ในวิชานี้`, 'bad'); }
        Scanner.beep(true);
        Scanner.pause();
        askScore(a, s, (saved) => {
          if (saved !== null) toast(`✓ ${s.name} ได้ ${saved}`, 'good');
          $('#count').textContent = `ให้คะแนนแล้ว ${Object.keys(a.scores).length} คน`;
          Scanner.resume();
        });
      },
      () => `ให้คะแนนแล้ว ${Object.keys(a.scores).length} คน`
    ));
  }

  function newAssignment() {
    const last = store.assignments(ui.subjectId).at(-1);
    const form = openDialog(`
      <h3>งานครั้งใหม่</h3>
      <label>ชื่องาน (ไม่ใส่ก็ได้)<input name="title"></label>
      <label>คะแนนเต็ม<input name="max" type="number" inputmode="decimal" min="1" step="any" value="${last?.max ?? 10}" required></label>
      <div class="row"><button class="btn" value="cancel" formnovalidate>ยกเลิก</button><button class="btn primary" value="ok">สร้าง</button></div>`);
    dialog.onclose = () => {
      if (dialog.returnValue !== 'ok') return;
      run(() => { ui.assignmentId = store.addAssignment(ui.subjectId, form.title.value, form.max.value).id; });
      render();
    };
    dialog.returnValue = '';
  }

  // done(คะแนนที่บันทึก หรือ null ถ้ายกเลิก)
  function askScore(a, s, done) {
    const old = a.scores[s.id]?.score;
    const form = openDialog(`
      <h3>${esc(s.name)}</h3>
      <p class="muted">${esc(assignmentName(a))}${old !== undefined ? ` · เคยให้ ${old}` : ''}</p>
      <label>คะแนน (เต็ม ${a.max})<input name="score" type="number" inputmode="decimal" min="0" max="${a.max}" step="any" value="${old ?? ''}" required autofocus></label>
      <div class="row">
        <button class="btn" value="cancel" formnovalidate>ยกเลิก</button>
        <button class="btn" type="button" data-act="full">เต็ม ${a.max}</button>
        <button class="btn primary" value="ok">บันทึก</button>
      </div>
      ${old !== undefined ? '<button class="btn link" value="clear" formnovalidate>ลบคะแนน</button>' : ''}`);
    on(form, 'full', () => { form.score.value = a.max; form.requestSubmit($('[value="ok"]', form)); });
    // ปุ่ม Enter บนแป้นพิมพ์ต้องหมายถึง "บันทึก" ไม่ใช่ปุ่มแรก
    form.score.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); form.requestSubmit($('[value="ok"]', form)); }
    });
    dialog.returnValue = '';
    dialog.onclose = () => {
      let saved = null;
      run(() => {
        if (dialog.returnValue === 'ok') { store.setScore(a.id, s.id, form.score.value); saved = Number(form.score.value); }
        if (dialog.returnValue === 'clear') store.setScore(a.id, s.id, null);
      });
      done(saved);
    };
  }

  // ---------- นักเรียน ----------
  function renderStudents() {
    const list = store.roster(ui.subjectId);
    view.innerHTML = `
      <div class="row">
        <button class="btn primary" data-act="add">+ เพิ่มรายคน</button>
        <label class="btn">นำเข้า Excel<input type="file" id="file" accept=".xlsx,.xls,.csv" hidden></label>
      </div>
      <div class="row">
        <button class="btn" data-act="print">พิมพ์บัตร QR ทั้งวิชา</button>
        <button class="btn" data-act="template">ไฟล์ตัวอย่าง</button>
      </div>
      <h3>รายชื่อ ${list.length} คน</h3>
      <ul class="list">${list.map((s) => `<li class="tap" data-act="edit" data-id="${s.id}">${rowHead(s)}<span class="muted">›</span></li>`).join('')}</ul>`;
    on(view, 'add', () => editStudent());
    on(view, 'edit', (el) => editStudent(list.find((s) => s.id === el.dataset.id)));
    on(view, 'print', () => printCards(list));
    on(view, 'template', () => {
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['เลขที่', 'ชื่อ-นามสกุล'], [1, 'เด็กชายตัวอย่าง หนึ่ง'], [2, 'เด็กหญิงตัวอย่าง สอง']]), 'รายชื่อ');
      XLSX.writeFile(wb, 'ตัวอย่างรายชื่อ.xlsx');
    });
    $('#file').addEventListener('change', (e) => importFile(e.target.files[0]));
  }

  function qrSvg(id) {
    const qr = qrcode(0, 'M');
    qr.addData(Store.toQr(id));
    qr.make();
    return qr.createSvgTag({ cellSize: 4, margin: 8, scalable: true });
  }

  function editStudent(s) {
    const form = openDialog(`
      <h3>${s ? 'ข้อมูลนักเรียน' : 'เพิ่มนักเรียน'}</h3>
      <label>เลขที่<input name="no" type="number" inputmode="numeric" min="1" value="${s?.no ?? ''}"></label>
      <label>ชื่อ-นามสกุล<input name="fullname" value="${esc(s?.name)}" required></label>
      ${s ? `<div class="qr">${qrSvg(s.id)}</div>` : ''}
      <div class="row"><button class="btn" value="cancel" formnovalidate>ยกเลิก</button><button class="btn primary" value="ok">บันทึก</button></div>
      ${s ? '<button class="btn link" value="remove" formnovalidate>เอาออกจากวิชานี้</button>' : ''}`);
    const subjectId = ui.subjectId;
    dialog.returnValue = '';
    dialog.onclose = () => {
      run(() => {
        if (dialog.returnValue === 'remove' && confirm(`เอา ${s.name} ออกจากวิชานี้?`)) store.removeFromSubject(subjectId, s.id);
        if (dialog.returnValue !== 'ok') return;
        const data = { id: s?.id, name: form.fullname.value, no: form.no.value ? Number(form.no.value) : null };
        if (!s) {
          const [plan] = store.planImport(subjectId, [data]);
          if (plan.kind === 'existing' && !confirm('มีชื่อนี้ในวิชาแล้ว ต้องการเพิ่มอีกคน (คนละคนกัน) ?')) return;
          if (plan.kind === 'same' && confirm(`พบ "${data.name}" ในวิชาอื่น เป็นคนเดียวกันใช่ไหม?\nตกลง = ใช้ QR เดิม\nยกเลิก = เป็นคนละคน`)) data.id = plan.matchId;
        }
        store.addStudent(subjectId, data);
      });
      render();
    };
  }

  async function importFile(file) {
    if (!file) return;
    const subjectId = ui.subjectId;
    let plan;
    try {
      const data = await file.arrayBuffer();
      // ไฟล์ CSV ต้องอ่านเป็นข้อความ UTF-8 ไม่อย่างนั้นภาษาไทยจะเพี้ยน
      const wb = /\.csv$/i.test(file.name)
        ? XLSX.read(new TextDecoder().decode(data), { type: 'string', raw: true })
        : XLSX.read(data);
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
      plan = store.planImport(subjectId, Store.parseRoster(rows));
    } catch (e) {
      return alert('อ่านไฟล์ไม่ได้: ' + e.message);
    }
    if (!plan.length) return alert('ไม่พบรายชื่อในไฟล์ (ต้องมีคอลัมน์ เลขที่ และ ชื่อ-นามสกุล)');

    const label = { new: 'ใหม่', existing: 'มีในวิชาแล้ว (อัปเดตเลขที่)', same: 'ชื่อตรงกับวิชาอื่น' };
    openDialog(`
      <h3>ตรวจก่อนนำเข้า ${plan.length} คน</h3>
      <p class="muted">ถ้าชื่อตรงกับวิชาอื่น ติ๊กไว้ = คนเดียวกัน ใช้ QR เดิม</p>
      <ul class="list preview">${plan.map((p, i) => `<li>${rowHead(p)}${p.kind === 'same'
        ? `<label class="check"><input type="checkbox" data-i="${i}" checked> คนเดียวกัน</label>`
        : `<small>${label[p.kind]}</small>`}</li>`).join('')}</ul>
      <div class="row"><button class="btn" value="cancel">ยกเลิก</button><button class="btn primary" value="ok">นำเข้า</button></div>`);
    dialog.returnValue = '';
    dialog.onclose = () => {
      if (dialog.returnValue !== 'ok') return render();
      dialog.querySelectorAll('input[data-i]').forEach((c) => { if (!c.checked) plan[c.dataset.i].kind = 'new'; });
      run(() => store.applyImport(subjectId, plan));
      render();
    };
  }

  function printCards(list) {
    const subject = store.state.subjects[ui.subjectId].name;
    $('#print').innerHTML = list.map((s) => `<div class="qrcard">${qrSvg(s.id)}<b>${esc(s.name)}</b><span>${esc(subject)} · เลขที่ ${s.no ?? '-'}</span></div>`).join('');
    window.print();
  }

  // ---------- ซิงก์ ----------
  function showStatus(s) {
    const el = $('#pending');
    el.textContent = !s.connected ? 'ยังไม่เชื่อมชีต'
      : s.error ? `⚠ ${s.error} · รอส่ง ${s.pending}`
      : s.pending ? `กำลังส่ง ${s.pending}`
      : s.busy ? 'กำลังซิงก์…' : '✓ ส่งครบ';
    el.classList.toggle('bad', !!s.error);
  }

  // ข้อมูลใหม่จากชีต: วาดหน้าใหม่เฉพาะตอนที่ครูไม่ได้กำลังพิมพ์หรือสแกนอยู่
  function refresh() {
    if (!dialog.open && !scanning && document.activeElement?.tagName !== 'INPUT') render();
  }

  // ---------- ตั้งค่า ----------
  function renderSettings() {
    const connected = sync.status().connected;
    view.innerHTML = `
      <h3>Google Sheets</h3>
      ${connected
        ? `<p class="muted">เชื่อมแล้ว ข้อมูลจะส่งขึ้นชีตเองเบื้องหลัง</p>
           <div class="row"><button class="btn primary" data-act="sync">ซิงก์ตอนนี้</button><button class="btn" data-act="disconnect">เลิกเชื่อม</button></div>`
        : `<form class="card" id="connect">
             <label>ลิงก์เว็บแอปจาก Apps Script<input name="url" type="url" placeholder="https://script.google.com/macros/s/…/exec" required></label>
             <label>PIN ครู<input name="pin" type="password" autocomplete="off" required></label>
             <button class="btn primary big">เชื่อมต่อ</button>
           </form>`}
      <h3>วิชา</h3>
      <ul class="list">${store.subjects().map((s) => `<li class="tap" data-act="rename" data-id="${s.id}"><span class="name">${esc(s.name)}</span><span class="muted">แก้ชื่อ</span></li>`).join('')}</ul>
      <button class="btn big" data-act="new-subject">+ เพิ่มวิชา</button>
      <h3>สำรองข้อมูล</h3>
      <p class="muted">${connected ? 'ดาวน์โหลดเก็บไว้เป็นครั้งคราวได้' : 'ตอนนี้ข้อมูลอยู่ในเบราว์เซอร์เครื่องนี้เท่านั้น ควรดาวน์โหลดไฟล์สำรองเก็บไว้จนกว่าจะเชื่อม Google Sheets'}</p>
      <div class="row">
        <button class="btn" data-act="export">ดาวน์โหลดไฟล์สำรอง</button>
        <label class="btn">กู้คืนจากไฟล์<input type="file" id="restore" accept=".json" hidden></label>
      </div>
      <button class="btn link" data-act="clear">ล้างข้อมูลในเครื่องนี้</button>`;
    on(view, 'sync', () => sync.flush(true));
    on(view, 'disconnect', () => {
      if (confirm('เลิกเชื่อมชีต? ข้อมูลในเครื่องและในชีตยังอยู่')) { sync.disconnect(); render(); }
    });
    on(view, 'clear', () => {
      const s = sync.status();
      const warn = s.connected
        ? (s.pending ? `ยังมี ${s.pending} รายการที่ยังไม่ขึ้นชีตและจะหายไป` : 'ข้อมูลในชีตยังอยู่ และจะดึงกลับมาได้')
        : 'ข้อมูลทั้งหมดจะหายถาวร ถ้าไม่มีไฟล์สำรอง';
      if (!confirm(`ล้างข้อมูลในเครื่องนี้?\n${warn}`)) return;
      store.clearAll();
      ui.sessionId = ui.assignmentId = null;
      render();
    });
    $('#connect')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.target;
      const button = $('button', form);
      button.disabled = true;
      button.textContent = 'กำลังเชื่อม…';
      try {
        await sync.connect(form.url.value, form.pin.value);
        render();
      } catch (err) {
        alert(err.name === 'TypeError' || err.name === 'AbortError' ? 'ติดต่อสคริปต์ไม่ได้ ตรวจลิงก์ สิทธิ์ "ทุกคน" และอินเทอร์เน็ต' : err.message);
        button.disabled = false;
        button.textContent = 'เชื่อมต่อ';
      }
    });
    on(view, 'new-subject', newSubject);
    on(view, 'rename', (el) => {
      const name = prompt('ชื่อวิชา', store.state.subjects[el.dataset.id].name);
      if (name !== null) { store.renameSubject(el.dataset.id, name); render(); }
    });
    on(view, 'export', () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([store.exportJson()], { type: 'application/json' }));
      a.download = `สำรองเช็คชื่อ-${today()}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    });
    $('#restore').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file || !confirm('ข้อมูลในเครื่องจะถูกแทนที่ด้วยไฟล์นี้ ทำต่อไหม?')) return;
      const text = await file.text();
      run(() => store.importJson(text));
      render();
    });
  }

  // ---------- เริ่มทำงาน ----------
  $('#subject').addEventListener('change', (e) => {
    ui.subjectId = e.target.value;
    ui.sessionId = ui.assignmentId = null;
    localStorage.setItem('classcheck.subject', ui.subjectId);
    render();
  });
  document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => { ui.tab = b.dataset.tab; render(); }));
  $('#scan-close').addEventListener('click', closeScanner);
  document.addEventListener('visibilitychange', () => document.hidden && closeScanner());
  // เปิดหลายแท็บ: โหลดข้อมูลล่าสุดก่อน จะได้ไม่เขียนทับกัน
  window.addEventListener('storage', (e) => {
    if (e.key === Store.KEY) { store.reload(); if (!dialog.open && !scanning) render(); }
  });
  sync = Sync.create({
    store,
    storage: localStorage,
    fetchFn: (...args) => fetch(...args),
    onStatus: showStatus,
    onData: refresh,
  });
  $('#pending').addEventListener('click', () => sync.flush(true));
  window.addEventListener('online', () => sync.flush(true));
  document.addEventListener('visibilitychange', () => sync.flush(!document.hidden));
  setInterval(() => { if (!document.hidden) sync.flush(true); }, 60000);
  navigator.storage?.persist?.();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  render();
  sync.flush(true);
})();
