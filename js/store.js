// ชั้นข้อมูลทั้งหมด: บันทึกลงเครื่องทันทีทุกครั้ง และจดคิว (outbox) ไว้ส่ง Google Sheets ในขั้นถัดไป
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Store = factory();
})(this, function () {
  'use strict';

  const KEY = 'classcheck.v1';
  const QR_PREFIX = 'CK1:';
  const ID_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  const empty = () => ({
    v: 1, students: {}, subjects: {}, enrollments: {}, sessions: {}, assignments: {}, queue: {},
  });

  function randomId(prefix) {
    const bytes = new Uint8Array(8);
    globalThis.crypto.getRandomValues(bytes);
    return prefix + Array.from(bytes, (b) => ID_CHARS[b % ID_CHARS.length]).join('');
  }

  const cleanName = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

  // ใช้เทียบว่าเป็นคนเดียวกันไหม โดยไม่สนคำนำหน้าและช่องว่าง
  const nameKey = (s) =>
    cleanName(s)
      .replace(/^(เด็กชาย|เด็กหญิง|ด\.\s?ช\.|ด\.\s?ญ\.|นางสาว|น\.\s?ส\.|นาย|นาง)\s*/, '')
      .replace(/\s/g, '')
      .toLowerCase();

  // รับแถวดิบจาก Excel (array ของ array) คืน [{no, name}]
  function parseRoster(rows) {
    let start = 0;
    let col = null;
    for (let i = 0; i < Math.min(rows.length, 15); i++) {
      const cells = (rows[i] || []).map((c) => cleanName(c));
      const name = cells.findIndex((c) => /^ชื่อ|name/i.test(c));
      if (name < 0) continue;
      col = {
        no: cells.findIndex((c) => /^(เลขที่|ลำดับ|no\.?$)/i.test(c)),
        name,
        last: cells.findIndex((c, j) => j !== name && /^(นาม\s?สกุล|สกุล|last)/i.test(c)),
        title: cells.findIndex((c) => /^คำนำหน้า/.test(c)),
        extra: [],
      };
      // หัวตาราง "ชื่อ-นามสกุล" ช่องเดียวคร่อมหลายคอลัมน์ (ผสานเซลล์): รวมคอลัมน์ไม่มีหัวที่อยู่ถัดไปด้วย
      const width = Math.max(...rows.slice(i).map((r) => (r || []).length));
      for (let j = name + 1; j < width && !cells[j]; j++) col.extra.push(j);
      start = i + 1;
      break;
    }
    const out = [];
    for (const row of rows.slice(start)) {
      if (!row) continue;
      let cells = row.map((c) => cleanName(c));
      let no, name;
      if (col) {
        no = col.no >= 0 ? cells[col.no] : '';
        name = cleanName(
          [
            col.title >= 0 ? cells[col.title] : '',
            cells[col.name],
            // ข้ามช่องตัวเลขหรือเครื่องหมายที่ไม่ใช่ชื่อ
            ...col.extra.map((j) => (/\p{L}{2}/u.test(cells[j] || '') ? cells[j] : '')),
            col.last >= 0 ? cells[col.last] : '',
          ].join(' ')
        );
        if (!cells[col.name]) continue;
      } else {
        cells = cells.filter(Boolean);
        if (!cells.length) continue;
        no = /^\d+$/.test(cells[0]) ? cells.shift() : '';
        name = cells.join(' ');
      }
      if (!name || /^\d+$/.test(name)) continue;
      out.push({ no: /^\d+$/.test(no) ? Number(no) : null, name });
    }
    return out;
  }

  function create(storage, now = () => Date.now(), onSave = () => {}) {
    let state = load();

    function load() {
      const raw = storage.getItem(KEY);
      return raw ? Object.assign(empty(), JSON.parse(raw)) : empty();
    }
    function save() {
      storage.setItem(KEY, JSON.stringify(state));
      onSave();
    }
    // คิวเก็บแบบ "รายการล่าสุดชนะ" ต่อ 1 ข้อมูล จึงไม่โตเกินจำเป็น และส่งซ้ำได้โดยไม่บันทึกซ้ำ
    function enqueue(key, type, data) {
      state.queue[key] = { opId: randomId('O'), type, data, ts: now() };
    }

    // ---------- วิชา ----------
    function addSubject(name) {
      name = cleanName(name);
      if (!name) throw new Error('กรุณาใส่ชื่อวิชา');
      const s = { id: randomId('J'), name };
      state.subjects[s.id] = s;
      state.enrollments[s.id] = {};
      enqueue('subject:' + s.id, 'subject', s);
      save();
      return s;
    }
    function renameSubject(id, name) {
      name = cleanName(name);
      if (!name) throw new Error('กรุณาใส่ชื่อวิชา');
      state.subjects[id].name = name;
      enqueue('subject:' + id, 'subject', state.subjects[id]);
      save();
    }
    const subjects = () => Object.values(state.subjects);

    // ---------- นักเรียน ----------
    const student = (id) => state.students[id] || null;
    const findByName = (name) => Object.values(state.students).filter((s) => nameKey(s.name) === nameKey(name));

    function roster(subjectId) {
      return Object.entries(state.enrollments[subjectId] || {})
        .map(([id, no]) => ({ id, no, name: state.students[id].name }))
        .sort((a, b) => (a.no ?? 1e9) - (b.no ?? 1e9) || a.name.localeCompare(b.name, 'th'));
    }

    function putStudent(subjectId, { id, name, no }) {
      name = cleanName(name);
      if (!name) throw new Error('กรุณาใส่ชื่อนักเรียน');
      if (!id) id = randomId('S');
      state.students[id] = { id, name };
      state.enrollments[subjectId][id] = no ?? null;
      enqueue('student:' + id, 'student', state.students[id]);
      enqueue(`enroll:${subjectId}:${id}`, 'enroll', { subjectId, studentId: id, no: no ?? null });
    }
    function addStudent(subjectId, data) {
      putStudent(subjectId, data);
      save();
    }
    function removeFromSubject(subjectId, studentId) {
      delete state.enrollments[subjectId][studentId];
      enqueue(`enroll:${subjectId}:${studentId}`, 'unenroll', { subjectId, studentId });
      save();
    }

    // วางแผนก่อนนำเข้า: existing = อยู่ในวิชานี้แล้ว, same = ชื่อตรงกับคนในวิชาอื่น, new = คนใหม่
    function planImport(subjectId, list) {
      const used = new Set();
      return list.map((row) => {
        const matches = findByName(row.name).filter((s) => !used.has(s.id));
        const here = matches.find((s) => s.id in state.enrollments[subjectId]);
        const hit = here || matches[0];
        if (hit) used.add(hit.id);
        return { ...row, matchId: hit ? hit.id : null, kind: here ? 'existing' : hit ? 'same' : 'new' };
      });
    }
    function applyImport(subjectId, plan) {
      for (const p of plan) {
        const id = p.kind === 'new' ? null : p.matchId;
        // ไฟล์ที่ไม่มีเลขที่ต้องไม่ลบเลขที่เดิม
        const no = p.no ?? (id ? state.enrollments[subjectId][id] : null);
        putStudent(subjectId, { id, name: id ? state.students[id].name : p.name, no });
      }
      save();
    }

    // ---------- เช็คชื่อ ----------
    function openSession(subjectId, date, period) {
      period = cleanName(period);
      let s = Object.values(state.sessions).find(
        (x) => x.subjectId === subjectId && x.date === date && x.period === period
      );
      if (!s) {
        // รหัสมาจากวิชา+วัน+คาบ เพื่อไม่ให้เกิดรอบซ้ำ
        s = { id: `${subjectId}_${date}_${period}`, subjectId, date, period, closed: false, records: {} };
        state.sessions[s.id] = s;
        enqueue('session:' + s.id, 'session', { id: s.id, subjectId, date, period });
        save();
      }
      return s;
    }
    function writeAttendance(sessionId, studentId, status) {
      const s = state.sessions[sessionId];
      const key = `att:${sessionId}:${studentId}`;
      if (status) s.records[studentId] = { status, at: now() };
      else delete s.records[studentId];
      enqueue(key, 'attendance', { sessionId, studentId, status: status || null, at: now() });
    }
    function setAttendance(sessionId, studentId, status) {
      writeAttendance(sessionId, studentId, status);
      save();
    }
    function scanAttendance(sessionId, studentId) {
      const s = state.sessions[sessionId];
      if (!(studentId in state.enrollments[s.subjectId])) return { result: 'not-enrolled' };
      const prev = s.records[studentId]?.status || null;
      if (prev === 'present') return { result: 'duplicate' };
      setAttendance(sessionId, studentId, 'present');
      return { result: 'ok', prev };
    }
    function closeSession(sessionId) {
      const s = state.sessions[sessionId];
      let n = 0;
      for (const id of Object.keys(state.enrollments[s.subjectId])) {
        if (!s.records[id]) {
          writeAttendance(sessionId, id, 'absent');
          n++;
        }
      }
      s.closed = true;
      const { records, ...info } = s;
      enqueue('session:' + s.id, 'session', info);
      save();
      return n;
    }

    // ---------- เช็คงาน ----------
    const assignments = (subjectId) =>
      Object.values(state.assignments).filter((a) => a.subjectId === subjectId).sort((a, b) => a.seq - b.seq);

    function addAssignment(subjectId, title, max) {
      max = Number(max);
      if (!(max > 0)) throw new Error('คะแนนเต็มต้องมากกว่า 0');
      const seq = assignments(subjectId).reduce((m, a) => Math.max(m, a.seq), 0) + 1;
      const a = { id: randomId('A'), subjectId, seq, title: cleanName(title), max, scores: {} };
      state.assignments[a.id] = a;
      enqueue('assignment:' + a.id, 'assignment', { id: a.id, subjectId, seq, title: a.title, max });
      save();
      return a;
    }
    function setScore(assignmentId, studentId, score) {
      const a = state.assignments[assignmentId];
      if (score === null) delete a.scores[studentId];
      else {
        if (String(score).trim() === '' || !(Number(score) >= 0 && Number(score) <= a.max))
          throw new Error(`คะแนนต้องอยู่ระหว่าง 0 ถึง ${a.max}`);
        score = Number(score);
        a.scores[studentId] = { score, at: now() };
      }
      enqueue(`score:${assignmentId}:${studentId}`, 'score', { assignmentId, studentId, score, at: now() });
      save();
    }

    // ---------- รายงานสรุป ----------
    // นับเฉพาะรอบที่ปิดแล้ว (รอบที่ยังไม่ปิดยังไม่รู้ว่าใครขาด)
    // อัตราเข้าเรียน = มา / รอบที่นักเรียนคนนั้นต้องเข้า (ลาไม่นับว่ามา)
    function report(subjectId) {
      const sessions = Object.values(state.sessions)
        .filter((s) => s.subjectId === subjectId && s.closed)
        .sort((a, b) => a.date.localeCompare(b.date) || a.period.localeCompare(b.period));
      const work = assignments(subjectId);
      const maxTotal = work.reduce((m, a) => m + a.max, 0);
      const students = roster(subjectId).map((st) => {
        const c = { present: 0, leave: 0, absent: 0 };
        for (const s of sessions) {
          const r = s.records[st.id]?.status;
          if (r in c) c[r]++;
        }
        const counted = c.present + c.leave + c.absent;
        const given = work.filter((a) => st.id in a.scores);
        const total = given.reduce((m, a) => m + a.scores[st.id].score, 0);
        const rate = counted ? c.present / counted : null;
        const missing = work.length - given.length;
        return {
          ...st, ...c, counted, rate,
          submitted: given.length, missing, total,
          scorePct: maxTotal ? total / maxTotal : null,
          watch: (rate !== null && rate < 0.8) || missing >= 2,
        };
      });
      const rated = students.filter((x) => x.rate !== null);
      return {
        sessions: sessions.length,
        assignments: work.length,
        maxTotal,
        students,
        avgRate: rated.length ? rated.reduce((m, x) => m + x.rate, 0) / rated.length : null,
        byAssignment: work.map((a) => {
          const got = students.filter((x) => a.scores[x.id]);
          return {
            id: a.id, seq: a.seq, title: a.title, max: a.max, submitted: got.length, of: students.length,
            avg: got.length ? got.reduce((m, x) => m + a.scores[x.id].score, 0) / got.length : null,
          };
        }),
      };
    }

    // ---------- สำรองข้อมูล ----------
    const exportJson = () => JSON.stringify(state);
    function importJson(text) {
      const data = JSON.parse(text);
      if (data?.v !== 1 || !data.students || !data.subjects) throw new Error('ไฟล์นี้ไม่ใช่ไฟล์สำรองของระบบ');
      state = Object.assign(empty(), data);
      requeueAll();
    }
    function clearAll() {
      state = empty();
      save();
    }

    // ---------- ซิงก์กับชีต ----------
    const outbox = (limit) => Object.entries(state.queue).slice(0, limit).map(([key, op]) => ({ key, ...op }));

    // ลบออกจากคิวเฉพาะรายการที่ยังไม่ถูกแก้ซ้ำระหว่างส่ง
    function ack(ops) {
      for (const op of ops) if (state.queue[op.key]?.opId === op.opId) delete state.queue[op.key];
      // ไม่เรียก onSave เพื่อไม่ให้วนส่งซ้ำ
      storage.setItem(KEY, JSON.stringify(state));
    }

    // ใส่ข้อมูลทั้งเครื่องลงคิว (ตอนเชื่อมชีตครั้งแรกหรือกู้คืน) ts ต่ำ = ไม่ทับข้อมูลที่ใหม่กว่าในชีต
    function requeueAll() {
      const add = (key, type, data, ts = 0) => {
        if (!state.queue[key]) state.queue[key] = { opId: randomId('O'), type, data, ts };
      };
      for (const s of Object.values(state.subjects)) add('subject:' + s.id, 'subject', s);
      for (const s of Object.values(state.students)) add('student:' + s.id, 'student', s);
      for (const [subjectId, list] of Object.entries(state.enrollments))
        for (const [studentId, no] of Object.entries(list))
          add(`enroll:${subjectId}:${studentId}`, 'enroll', { subjectId, studentId, no });
      for (const { records, ...info } of Object.values(state.sessions)) {
        add('session:' + info.id, 'session', info);
        for (const [studentId, r] of Object.entries(records))
          add(`att:${info.id}:${studentId}`, 'attendance', { sessionId: info.id, studentId, status: r.status, at: r.at }, r.at);
      }
      for (const { scores, ...info } of Object.values(state.assignments)) {
        add('assignment:' + info.id, 'assignment', info);
        for (const [studentId, r] of Object.entries(scores))
          add(`score:${info.id}:${studentId}`, 'score', { assignmentId: info.id, studentId, score: r.score, at: r.at }, r.at);
      }
      save();
    }

    // รวมข้อมูลจากชีตเข้าเครื่อง รายการที่ยังรอส่งถือว่าในเครื่องใหม่กว่า
    // แก้ object เดิมในที่ ไม่สร้างใหม่ หน้าจอที่ถืออ้างอิงอยู่จะได้ไม่ค้างของเก่า
    function applyRemote(data) {
      const before = JSON.stringify(state);
      const waiting = (key) => key in state.queue;
      for (const r of data.subjects) {
        if (waiting('subject:' + r.id)) continue;
        state.subjects[r.id] = Object.assign(state.subjects[r.id] || {}, { id: r.id, name: r.name });
        state.enrollments[r.id] = state.enrollments[r.id] || {};
      }
      for (const r of data.students) {
        if (waiting('student:' + r.id)) continue;
        state.students[r.id] = Object.assign(state.students[r.id] || {}, { id: r.id, name: r.name });
      }
      for (const r of data.enroll) {
        const list = state.enrollments[r.subjectId];
        if (!list || !state.students[r.studentId] || waiting(`enroll:${r.subjectId}:${r.studentId}`)) continue;
        if (Number(r.deleted) === 1) delete list[r.studentId];
        else list[r.studentId] = r.no === '' ? null : Number(r.no);
      }
      for (const r of data.sessions) {
        const s = (state.sessions[r.id] = state.sessions[r.id] ||
          { id: r.id, subjectId: r.subjectId, date: r.date, period: r.period, closed: false, records: {} });
        s.closed = s.closed || Number(r.closed) === 1;
      }
      for (const r of data.attendance) {
        const s = state.sessions[r.sessionId];
        if (!s || waiting(`att:${r.sessionId}:${r.studentId}`)) continue;
        if (r.status) s.records[r.studentId] = { status: r.status, at: Number(r.at) };
        else delete s.records[r.studentId];
      }
      for (const r of data.assignments) {
        if (waiting('assignment:' + r.id)) continue;
        const a = (state.assignments[r.id] = state.assignments[r.id] || { id: r.id, scores: {} });
        Object.assign(a, { subjectId: r.subjectId, seq: Number(r.seq), title: r.title, max: Number(r.max) });
      }
      for (const r of data.scores) {
        const a = state.assignments[r.assignmentId];
        if (!a || waiting(`score:${r.assignmentId}:${r.studentId}`)) continue;
        if (r.score === '') delete a.scores[r.studentId];
        else a.scores[r.studentId] = { score: Number(r.score), at: Number(r.at) };
      }
      const changed = JSON.stringify(state) !== before;
      if (changed) storage.setItem(KEY, JSON.stringify(state));
      return changed;
    }

    return {
      get state() { return state; },
      reload() { state = load(); },
      pending: () => Object.keys(state.queue).length,
      addSubject, renameSubject, subjects,
      student, roster, addStudent, removeFromSubject, planImport, applyImport,
      openSession, setAttendance, scanAttendance, closeSession,
      assignments, addAssignment, setScore, report,
      exportJson, importJson, clearAll,
      outbox, ack, requeueAll, applyRemote,
    };
  }

  return {
    create, parseRoster, nameKey, KEY,
    toQr: (id) => QR_PREFIX + id,
    fromQr: (text) => (String(text).startsWith(QR_PREFIX) ? String(text).slice(QR_PREFIX.length) : null),
  };
});
