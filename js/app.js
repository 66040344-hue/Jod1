(function () {
  'use strict';

  let sync = null;
  const store = Store.create(Env.storage, undefined, () => sync?.schedule());
  const $ = (sel, el = document) => el.querySelector(sel);
  const view = $('#view');
  const dialog = $('#dialog');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const today = () => new Date().toLocaleDateString('sv-SE');
  const thaiDate = (d) => new Date(d + 'T00:00').toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' });
  const STATUS = { present: 'มา', leave: 'ลา', absent: 'ขาด' };

  const ui = {
    tab: 'attend',
    subjectId: Env.storage.getItem('classcheck.subject'),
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

  const rowHead = (s) => `<span class="no n${(s.no || 0) % 5}">${s.no ?? '-'}</span><span class="name">${esc(s.name)}</span>`;

  const ICON = {
    camera: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7z"/></svg>',
    back: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
    plus: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  };
  const backButton = `<button class="btn back" data-act="back">${ICON.back}กลับ</button>`;
  const emptyDuck = (text, extra = '') => `<div class="empty"><img src="icons/duck.svg" alt=""><div class="ripple"></div><p>${text}</p>${extra}</div>`;

  // ฉากหัวหน้าจอ: เป็ดแตะแล้วร้องได้
  function hero(title, facts) {
    return `<section class="hero">
      <span class="sun"></span><span class="cloud a"></span><span class="cloud b"></span>
      <h2>${title}</h2>
      <ul>${facts.map(([n, label]) => `<li><b data-count="${n}">${n}</b> ${label}</li>`).join('')}</ul>
      <span class="bubble" aria-live="polite">แตะเป็ดสิ</span>
      <button type="button" class="mascot" aria-label="ทักเป็ด"><img src="icons/duck.svg" alt=""></button>
      <span class="wave back"></span><span class="wave front"></span>
    </section>`;
  }
  const CHEERS = ['ก้าบ! สู้ๆ นะครู', 'วันนี้ก็เก่งมาก', 'ก้าบๆ พร้อมเช็คแล้ว', 'อย่าลืมดื่มน้ำนะ', 'เด็กๆ โชคดีจัง'];
  let cheer = 0;
  view.addEventListener('click', (e) => {
    const duck = e.target.closest('.mascot, .pond img');
    if (!duck) return;
    Fun.quack();
    Fun.burst(duck, '💗');
    duck.classList.remove('hop');
    void duck.offsetWidth;
    duck.classList.add('hop');
    const bubble = duck.parentElement.querySelector('.bubble');
    if (bubble) bubble.textContent = CHEERS[cheer++ % CHEERS.length];
  });

  // ตัวเลขวิ่งขึ้นตอนเปิดหน้าใหม่
  function countUp() {
    view.querySelectorAll('[data-count]').forEach((el) => {
      const goal = Number(el.dataset.count);
      const from = performance.now();
      const step = (now) => {
        const t = Math.min(1, (now - from) / 600);
        el.textContent = Math.round(goal * (1 - (1 - t) ** 3));
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }
  const meter = (done, total) => `<span class="meter"><i style="width:${total ? (done / total) * 100 : 0}%"></i></span>`;

  // บ่อน้ำแสดงความคืบหน้า: จำตำแหน่งเดิมไว้ เป็ดจะได้ว่ายต่อจากจุดเดิมหลังวาดหน้าใหม่
  const swum = {};
  function pond(key, done, total, label) {
    const p = total ? done / total : 0;
    return `<div class="pond" data-key="${esc(key)}" data-p="${p}">
      <div class="pond-water"><img src="icons/duck.svg" alt="" style="--p:${swum[key] ?? p}"></div>
      <div class="pond-label"><span>${label}</span><span>${total && done === total ? 'ครบแล้ว เก่งมาก!' : `${done} / ${total} คน`}</span></div>
    </div>`;
  }
  function swim() {
    const el = $('.pond', view);
    if (!el) return;
    const duck = $('img', el);
    duck.getBoundingClientRect();
    duck.style.setProperty('--p', el.dataset.p);
    if (swum[el.dataset.key] < 1 && Number(el.dataset.p) === 1) Fun.confetti();
    swum[el.dataset.key] = Number(el.dataset.p);
  }

  function askName(title, value, done) {
    const form = openDialog(`
      <h3>${title}</h3>
      <label>ชื่อวิชา<input name="subject" value="${esc(value)}" placeholder="เช่น คณิตศาสตร์ ม.1/2" required autofocus></label>
      <div class="row"><button class="btn" type="button" data-act="cancel">ยกเลิก</button><button class="btn primary" value="ok">บันทึก</button></div>`);
    on(form, 'cancel', () => dialog.close());
    dialog.returnValue = '';
    dialog.onclose = () => {
      if (dialog.returnValue !== 'ok') return;
      run(() => done(form.subject.value));
      render();
    };
  }

  // ---------- โครงหน้า ----------
  let screen = '';
  function render() {
    draw();
    const next = [ui.tab, ui.subjectId, ui.sessionId, ui.assignmentId].join('|');
    const moved = next !== screen;
    screen = next;
    view.classList.toggle('enter', moved);
    if (moved) countUp();
    swim();
  }

  function draw() {
    const subjects = store.subjects();
    if (!subjects.some((s) => s.id === ui.subjectId)) ui.subjectId = subjects[0]?.id || null;
    $('#subject').innerHTML = subjects.length
      ? subjects.map((s) => `<option value="${s.id}" ${s.id === ui.subjectId ? 'selected' : ''}>${esc(s.name)}</option>`).join('')
      : '<option>ยังไม่มีวิชา</option>';
    showStatus(sync.status());
    document.querySelectorAll('.tabs button').forEach((b, i) => {
      b.classList.toggle('active', b.dataset.tab === ui.tab);
      if (b.dataset.tab === ui.tab) b.parentElement.style.setProperty('--i', i);
    });

    $('#more')?.classList.toggle('active', ui.tab === 'report' || ui.tab === 'settings');
    if (ui.tab === 'settings') return renderSettings();
    if (!ui.subjectId) {
      view.innerHTML = emptyDuck('เริ่มจากเพิ่มวิชาแรกกันเลย', `<button class="btn primary" data-act="new-subject">${ICON.plus}เพิ่มวิชา</button>`);
      return on(view, 'new-subject', newSubject);
    }
    ({ attend: renderAttend, score: renderScore, students: renderStudents, report: renderReport, board: renderBoard })[ui.tab]();
  }

  function newSubject() {
    askName('เพิ่มวิชา', '', (name) => {
      ui.subjectId = store.addSubject(name).id;
      Env.storage.setItem('classcheck.subject', ui.subjectId);
    });
  }

  // ---------- เช็คชื่อ ----------
  function renderAttend() {
    const session = store.state.sessions[ui.sessionId];
    if (!session || session.subjectId !== ui.subjectId) return renderAttendStart();

    const list = store.roster(ui.subjectId);
    const count = { present: 0, leave: 0, absent: 0 };
    list.forEach((s) => session.records[s.id] && count[session.records[s.id].status]++);
    const waiting = list.length - count.present - count.leave - count.absent;
    const tally = Env.dev ? presentTally(session) : null;

    view.innerHTML = `
      <div class="bar">
        ${backButton}
        <strong>${thaiDate(session.date)} ${esc(session.period)}</strong>
      </div>
      ${pond(session.id, list.length - waiting, list.length, 'เช็คแล้ว')}
      <div class="stats">
        <div class="present"><b>${count.present}</b>มา</div><div class="leave"><b>${count.leave}</b>ลา</div>
        <div class="absent"><b>${count.absent}</b>ขาด</div><div><b>${waiting}</b>ยังไม่เช็ค</div>
      </div>
      <button class="btn primary big" data-act="scan">${ICON.camera}สแกนเช็คชื่อ</button>
      <ul class="list">
        ${list.map((s) => {
          const st = session.records[s.id]?.status;
          return `<li class="${st || ''}">${tally ? rowHeadStack(s, tally[s.id], st === 'present') : rowHead(s)}<span class="seg">${Object.entries(STATUS)
            .map(([k, label]) => `<button aria-pressed="${st === k}" data-act="set" data-id="${s.id}" data-status="${k}" class="${st === k ? 'on ' + k : ''}">${label}</button>`)
            .join('')}</span></li>`;
        }).join('')}
      </ul>
      <button class="btn big" data-act="close">${session.closed ? 'ปิดรอบแล้ว · ตั้งคนที่เหลือเป็นขาดอีกครั้ง' : 'ปิดการเช็คชื่อ (ที่เหลือ = ขาด)'}</button>`;

    on(view, 'back', () => { ui.sessionId = null; render(); });
    on(view, 'scan', () => scanAttend(session.id));
    on(view, 'set', (el) => {
      const same = session.records[el.dataset.id]?.status === el.dataset.status;
      const { id, status } = el.dataset;
      store.setAttendance(session.id, id, same ? null : status);
      render();
      const button = $(`[data-id="${id}"][data-status="${status}"]`, view);
      if (same || !button) return;
      button.classList.add('pop');
      Fun.burst(button, { present: '⭐', leave: '💌', absent: '💧' }[status]);
    });
    on(view, 'close', () => {
      if (!confirm(`ตั้งคนที่ยังไม่เช็ค ${waiting} คน เป็น "ขาด" ?`)) return;
      store.closeSession(session.id);
      render();
    });
  }

  // ทดลองเฉพาะ dev: จำนวนครั้งที่มาเรียนสะสม (นับถึงรอบนี้) เป็นกองบล็อกต่อกันขึ้นไป
  function presentTally(session) {
    const key = (x) => x.date + '|' + x.period;
    const out = {};
    for (const x of Object.values(store.state.sessions)) {
      if (x.subjectId !== session.subjectId || key(x) > key(session)) continue;
      for (const [id, r] of Object.entries(x.records)) if (r.status === 'present') out[id] = (out[id] || 0) + 1;
    }
    return out;
  }

  function rowHeadStack(s, n = 0, fresh) {
    const SHOW = 14;
    const blocks = Array.from({ length: Math.min(n, SHOW) }, (_, i) => {
      const step = n > SHOW ? n - SHOW + i + 1 : i + 1; // ลำดับครั้งที่แท้จริงของบล็อก
      const star = step % 5 === 0;
      const last = fresh && i === Math.min(n, SHOW) - 1;
      return `<i class="blk c${step % 5}${star ? ' star' : ''}${last ? ' new' : ''}">${star ? '★' : ''}</i>`;
    }).join('');
    return `<span class="no n${(s.no || 0) % 5}">${s.no ?? '-'}</span><span class="name">${esc(s.name)}
      <span class="stack" title="มาเรียนสะสม ${n} ครั้ง">${n > SHOW ? '<em>…</em>' : ''}${blocks}<b>${n ? n + ' ครั้ง' : 'ยังไม่เคยมา'}</b></span></span>`;
  }

  function renderAttendStart() {
    const past = Object.values(store.state.sessions)
      .filter((s) => s.subjectId === ui.subjectId)
      .sort((a, b) => b.date.localeCompare(a.date) || b.period.localeCompare(a.period));
    view.innerHTML = `
      ${hero('เช็คชื่อกันเลย', [[store.roster(ui.subjectId).length, 'นักเรียน'], [past.length, 'ครั้งที่เช็ค']])}
      <div class="card">
        <label>วันที่<input type="date" id="date" value="${ui.date}"></label>
        <label>คาบ (ไม่ใส่ก็ได้)<input id="period" value="${esc(ui.period)}" placeholder="เช่น คาบ 2"></label>
        <button class="btn primary big" data-act="open">เริ่มเช็คชื่อ</button>
      </div>
      ${past.length ? '<h3>ย้อนหลัง</h3>' : ''}
      <ul class="list">
        ${past.map((s) => {
          const came = Object.values(s.records).filter((r) => r.status === 'present').length;
          return `<li class="tap" data-act="resume" data-id="${esc(s.id)}"><span class="name">${thaiDate(s.date)} ${esc(s.period)}${meter(came, store.roster(ui.subjectId).length)}</span><span>มา ${came} คน${s.closed ? '' : ' · ยังไม่ปิด'}</span></li>`;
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


  // ---------- บอร์ดจอใหญ่ (ทดลองใน dev) ----------
  // เริ่มว่าง ๆ พอมีคนสแกน QR (จากมือถือเครื่องไหนก็ได้ที่ต่อชีตเดียวกัน) ชื่อจะเด้งขึ้นพร้อมป้ายแรงค์
  const board = { subjectId: null, armed: false, seen: new Set(), cards: [] };
  const BOARD_MAX = 8;

  function presentKeys(subjectId) {
    const out = [];
    for (const x of Object.values(store.state.sessions)) {
      if (x.subjectId !== subjectId) continue;
      for (const [id, r] of Object.entries(x.records)) {
        if (r.status === 'present') out.push({ key: `${x.id}:${id}:${r.at}`, studentId: id, at: r.at });
      }
    }
    return out;
  }

  function presentCount(subjectId, studentId) {
    return Object.values(store.state.sessions)
      .filter((x) => x.subjectId === subjectId && x.records[studentId]?.status === 'present').length;
  }

  function boardCard(studentId, fresh) {
    const n = presentCount(ui.subjectId, studentId);
    const rank = Rank.forCount(n);
    const s = store.student(studentId);
    if (!rank || !s) return null;
    const up = n === rank.min && rank.level > 1;
    return `<article class="bcard${fresh ? ' fresh' : ''}" style="--ra:${rank.a};--rb:${rank.b}">
      ${Rank.badge(rank)}
      <div class="btext">
        <h3>${esc(Rank.firstName(s.name))}</h3>
        <span class="btier">${rank.name}</span>
        <span class="bcount">มาเรียนแล้ว ${n} ครั้ง</span>
      </div>
      ${up ? '<span class="rankup">RANK UP!</span>' : ''}
    </article>`;
  }

  function renderBoard() {
    const subject = store.state.subjects[ui.subjectId];
    let el = $('.board', view);
    if (el && board.subjectId === ui.subjectId) return;
    board.subjectId = ui.subjectId;
    board.armed = false;
    view.innerHTML = `
      <section class="board">
        <header><b>${esc(subject?.name || '')}</b>
          <span><button class="btn" data-act="board-clear">ล้างบอร์ด</button><button class="btn" data-act="board-full">เต็มจอ</button></span></header>
        <div class="bgrid"></div>
        <p class="bempty">สแกน QR เพื่อเช็คชื่อ<br><small>ชื่อจะเด้งขึ้นที่นี่</small></p>
      </section>`;
    el = $('.board', view);
    on(view, 'board-full', () => (document.fullscreenElement ? document.exitFullscreen() : el.requestFullscreen()));
    on(view, 'board-clear', () => { $('.bgrid', view).innerHTML = ''; el.classList.remove('has'); });
    // ดึงข้อมูลล่าสุดก่อน แล้วค่อยจำของที่มีอยู่แล้ว เพื่อไม่ให้ของเก่าเด้งขึ้นมา
    const arm = () => { board.seen = new Set(presentKeys(ui.subjectId).map((r) => r.key)); board.armed = true; };
    Promise.resolve(sync.flush(true)).then(arm, arm);
  }

  function boardPoll() {
    if (ui.tab !== 'board' || !board.armed || !$('.board', view)) return;
    const fresh = presentKeys(ui.subjectId).filter((r) => !board.seen.has(r.key)).sort((a, b) => a.at - b.at);
    if (!fresh.length) return;
    const grid = $('.bgrid', view);
    for (const r of fresh) {
      board.seen.add(r.key);
      const html = boardCard(r.studentId, true);
      if (!html) continue;
      grid.insertAdjacentHTML('afterbegin', html);
      grid.children[1]?.classList.remove('fresh');
      if (html.includes('rankup')) Fun.confetti(); else Fun.quack();
    }
    while (grid.children.length > BOARD_MAX) grid.lastElementChild.remove();
    $('.board', view).classList.add('has');
  }
  setInterval(boardPoll, 800);
  setInterval(() => { if (ui.tab === 'board' && !document.hidden) sync.flush(true); }, 4000);

  // ---------- เช็คงาน ----------
  const assignmentName = (a) => `ครั้งที่ ${a.seq}${a.title ? ' · ' + a.title : ''}`;

  function renderScore() {
    const all = store.assignments(ui.subjectId);
    const list = store.roster(ui.subjectId);
    const a = store.state.assignments[ui.assignmentId];

    if (!a || a.subjectId !== ui.subjectId) {
      view.innerHTML = `
        ${hero('เก็บคะแนนงาน', [[all.length, 'งาน'], [list.length, 'นักเรียน']])}
        <button class="btn primary big" data-act="new">${ICON.plus}งานครั้งใหม่</button>
        ${all.length ? '' : '<p class="hint">ยังไม่มีงาน สร้างงานครั้งแรกได้เลย</p>'}
        <ul class="list">
          ${[...all].reverse().map((x) => `<li class="tap" data-act="pick" data-id="${x.id}"><span class="name">${esc(assignmentName(x))}<small>เต็ม ${x.max}</small>${meter(list.filter((s) => x.scores[s.id]).length, list.length)}</span><span>ส่ง ${list.filter((s) => x.scores[s.id]).length}/${list.length}</span></li>`).join('')}
        </ul>`;
      on(view, 'new', newAssignment);
      return on(view, 'pick', (el) => { ui.assignmentId = el.dataset.id; render(); });
    }

    view.innerHTML = `
      <div class="bar">
        ${backButton}
        <strong>${esc(assignmentName(a))} (เต็ม ${a.max})</strong>
      </div>
      ${pond(a.id, list.filter((s) => a.scores[s.id]).length, list.length, 'ส่งงานแล้ว')}
      <button class="btn primary big" data-act="scan">${ICON.camera}สแกนให้คะแนน</button>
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
    const quick = Number.isInteger(a.max) && a.max <= 20;
    const form = openDialog(`
      <h3 ${quick ? 'tabindex="-1" autofocus' : ''}>${esc(s.name)}</h3>
      <p class="muted">${esc(assignmentName(a))}${old !== undefined ? ` · เคยให้ ${old}` : ''}</p>
      <label>คะแนน (เต็ม ${a.max})<input name="score" type="number" inputmode="decimal" min="0" max="${a.max}" step="any" value="${old ?? ''}" required ${quick ? '' : 'autofocus'}></label>
      ${quick ? `<p class="muted">แตะคะแนนเพื่อบันทึกทันที</p><div class="chips">${Array.from({ length: a.max + 1 }, (_, n) => `<button type="button" data-act="chip" data-n="${n}" class="${old === n ? 'on' : ''}">${n}</button>`).join('')}</div>` : ''}
      <div class="row">
        <button class="btn" value="cancel" formnovalidate>ยกเลิก</button>
        ${quick ? '' : `<button class="btn" type="button" data-act="full">เต็ม ${a.max}</button>`}
        <button class="btn primary" value="ok">บันทึก</button>
      </div>
      ${old !== undefined ? '<button class="btn link" value="clear" formnovalidate>ลบคะแนน</button>' : ''}`);
    on(form, 'chip', (el) => { form.score.value = el.dataset.n; form.requestSubmit($('[value="ok"]', form)); });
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
      ${hero('เพื่อนร่วมห้อง', [[list.length, 'คน']])}
      <div class="row wide-only">
        <button class="btn primary" data-act="add">${ICON.plus}เพิ่มรายคน</button>
        <label class="btn">นำเข้า Excel<input type="file" id="file" accept=".xlsx,.xls,.csv" hidden></label>
      </div>
      <div class="row wide-only">
        <button class="btn" data-act="print">พิมพ์บัตร QR ทั้งวิชา</button>
        <button class="btn" data-act="template">ไฟล์ตัวอย่าง</button>
      </div>
      <h3>รายชื่อ ${list.length} คน</h3>
      ${list.length ? '' : '<p class="hint">ยังไม่มีนักเรียน เพิ่มรายคนหรือนำเข้า Excel</p>'}
      <ul class="list">${list.map((s) => `<li class="tap" data-act="edit" data-id="${s.id}">${rowHead(s)}<span class="chev">›</span></li>`).join('')}</ul>`;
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

  // ---------- รายงานสรุป ----------
  const pctText = (x) => (x === null ? '-' : Math.round(x * 100) + '%');
  const tone = (x, good, warn) => (x === null ? '' : x >= good ? 'good' : x >= warn ? 'warn' : 'bad');

  function renderReport() {
    const r = store.report(ui.subjectId);
    const subject = store.state.subjects[ui.subjectId].name;
    if (!r.students.length) {
      view.innerHTML = emptyDuck('ยังไม่มีนักเรียนในวิชานี้ เพิ่มก่อนแล้วรายงานจะขึ้นที่นี่');
      return;
    }
    const watch = r.students.filter((x) => x.watch);
    view.innerHTML = `
      ${hero('รายงานสรุป', [[r.sessions, 'รอบที่เช็คชื่อแล้ว'], [r.assignments, 'งาน'], [watch.length, 'คนที่ควรติดตาม']])}
      <div class="stats">
        <div><b>${pctText(r.avgRate)}</b>เข้าเรียนเฉลี่ย</div>
        <div><b>${r.students.length}</b>นักเรียน</div>
        <div class="absent"><b>${watch.length}</b>ติดตาม</div>
        <div><b>${r.maxTotal}</b>คะแนนเต็มรวม</div>
      </div>
      <p class="hint">นับเฉพาะรอบที่กด "ปิดรอบ" แล้ว · ติดตาม = เข้าเรียนต่ำกว่า 80% หรือค้างงาน 2 ชิ้นขึ้นไป</p>
      <button class="btn primary big" data-act="xlsx">ดาวน์โหลดรายงาน Excel</button>
      <h3>รายบุคคล</h3>
      <ul class="list rep-list">
        <li class="rep-head"><span></span><span>มา</span><span>ค้างงาน</span><span>คะแนน</span></li>
        ${r.students.map((x) => `<li class="${x.watch ? 'watch' : ''}">${rowHead(x)}${x.watch ? '<span class="flag">ติดตาม</span>' : ''}
          <span class="pct ${tone(x.rate, 0.8, 0.6)}">${pctText(x.rate)}</span>
          <span class="pct ${x.missing >= 2 ? 'bad' : x.missing ? 'warn' : 'good'}">${r.assignments ? x.missing : '-'}</span>
          <span class="pct">${r.assignments ? x.total : '-'}</span></li>`).join('')}
      </ul>
      <h3>รายงานตามงาน</h3>
      <ul class="list">
        ${r.byAssignment.map((a) => `<li><span class="name">${esc(assignmentName(a))}<small>เต็ม ${a.max} · เฉลี่ย ${a.avg === null ? '-' : Math.round(a.avg * 10) / 10}</small>${meter(a.submitted, a.of)}</span><span>ส่ง ${a.submitted}/${a.of}</span></li>`).join('')}
      </ul>
      ${r.assignments ? '' : '<p class="hint">ยังไม่มีงานในวิชานี้</p>'}`;
    on(view, 'xlsx', () => {
      const head = ['เลขที่', 'ชื่อ', 'มา', 'ลา', 'ขาด', 'เข้าเรียน %', ...r.byAssignment.map((a) => `${assignmentName(a)} (เต็ม ${a.max})`), `รวม (เต็ม ${r.maxTotal})`];
      const rows = r.students.map((x) => [
        x.no ?? '', x.name, x.present, x.leave, x.absent, x.rate === null ? '' : Math.round(x.rate * 100),
        ...store.assignments(ui.subjectId).map((a) => a.scores[x.id]?.score ?? ''), x.total,
      ]);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([head, ...rows]), 'รายงาน');
      XLSX.writeFile(wb, `รายงาน-${subject}-${today()}.xlsx`);
    });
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
    $('#print').innerHTML = list.map((s) => `<div class="qrcard"><img src="icons/duck.svg" alt="">${qrSvg(s.id)}<b>${esc(s.name)}</b><span>${esc(subject)} · เลขที่ ${s.no ?? '-'}</span></div>`).join('');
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
      ${Env.dev ? `<h3>หน้าตา</h3>
      <div class="row">
        <button class="btn ${Env.theme() === 'cute' ? 'primary' : ''}" data-act="theme" data-t="cute">น่ารัก</button>
        <button class="btn ${Env.theme() === 'formal' ? 'primary' : ''}" data-act="theme" data-t="formal">ทางการ</button>
      </div>` : ''}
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
      <button class="btn big" data-act="new-subject">${ICON.plus}เพิ่มวิชา</button>
      <h3>สำรองข้อมูล</h3>
      <p class="muted">${connected ? 'ดาวน์โหลดเก็บไว้เป็นครั้งคราวได้' : 'ตอนนี้ข้อมูลอยู่ในเบราว์เซอร์เครื่องนี้เท่านั้น ควรดาวน์โหลดไฟล์สำรองเก็บไว้จนกว่าจะเชื่อม Google Sheets'}</p>
      <div class="row">
        <button class="btn" data-act="export">ดาวน์โหลดไฟล์สำรอง</button>
        <label class="btn">กู้คืนจากไฟล์<input type="file" id="restore" accept=".json" hidden></label>
      </div>
      <button class="btn link" data-act="clear">ล้างข้อมูลในเครื่องนี้</button>`;
    on(view, 'theme', (el) => { Env.setTheme(el.dataset.t); render(); });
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
      askName('แก้ชื่อวิชา', store.state.subjects[el.dataset.id].name, (name) => store.renameSubject(el.dataset.id, name));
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
  // มือถือ: รายงานกับตั้งค่าเข้าทางปุ่มเมนูมุมบน
  $('#more')?.addEventListener('click', () => {
    const form = openDialog(`
      <h3>เมนูเพิ่มเติม</h3>
      <div class="menu">
        <button class="btn big" type="button" data-act="go" data-tab="report">รายงานสรุป</button>
        <button class="btn big" type="button" data-act="go" data-tab="settings">ตั้งค่าและสำรองข้อมูล</button>
      </div>
      <button class="btn" type="button" data-act="cancel">ปิด</button>`);
    on(form, 'cancel', () => dialog.close());
    on(form, 'go', (el) => { dialog.close(); ui.tab = el.dataset.tab; render(); });
  });
  $('#subject').addEventListener('change', (e) => {
    ui.subjectId = e.target.value;
    ui.sessionId = ui.assignmentId = null;
    Env.storage.setItem('classcheck.subject', ui.subjectId);
    render();
  });
  document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => { ui.tab = b.dataset.tab; render(); }));
  $('#scan-close').addEventListener('click', closeScanner);
  document.addEventListener('visibilitychange', () => document.hidden && closeScanner());
  // เปิดหลายแท็บ: โหลดข้อมูลล่าสุดก่อน จะได้ไม่เขียนทับกัน
  window.addEventListener('storage', (e) => {
    if (e.key === Env.key(Store.KEY)) { store.reload(); if (!dialog.open && !scanning) render(); }
  });
  sync = Sync.create({
    store,
    storage: Env.storage,
    fetchFn: (...args) => fetch(...args),
    onStatus: showStatus,
    onData: refresh,
  });
  $('#pending').addEventListener('click', () => sync.flush(true));
  window.addEventListener('online', () => sync.flush(true));
  document.addEventListener('visibilitychange', () => sync.flush(!document.hidden));
  setInterval(() => { if (!document.hidden) sync.flush(true); }, 60000);
  navigator.storage?.persist?.();
  if (!Env.dev && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  render();
  sync.flush(true);
})();
