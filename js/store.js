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
      };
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
          [col.title >= 0 ? cells[col.title] : '', cells[col.name], col.last >= 0 ? cells[col.last] : ''].join(' ')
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

  function create(storage, now = () => Date.now()) {
    let state = load();

    function load() {
      const raw = storage.getItem(KEY);
      return raw ? Object.assign(empty(), JSON.parse(raw)) : empty();
    }
    function save() {
      storage.setItem(KEY, JSON.stringify(state));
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

    // ---------- สำรองข้อมูล ----------
    const exportJson = () => JSON.stringify(state);
    function importJson(text) {
      const data = JSON.parse(text);
      if (data?.v !== 1 || !data.students || !data.subjects) throw new Error('ไฟล์นี้ไม่ใช่ไฟล์สำรองของระบบ');
      state = Object.assign(empty(), data);
      save();
    }

    return {
      get state() { return state; },
      reload() { state = load(); },
      pending: () => Object.keys(state.queue).length,
      addSubject, renameSubject, subjects,
      student, roster, addStudent, removeFromSubject, planImport, applyImport,
      openSession, setAttendance, scanAttendance, closeSession,
      assignments, addAssignment, setScore,
      exportJson, importJson,
    };
  }

  return {
    create, parseRoster, nameKey, KEY,
    toQr: (id) => QR_PREFIX + id,
    fromQr: (text) => (String(text).startsWith(QR_PREFIX) ? String(text).slice(QR_PREFIX.length) : null),
  };
});
