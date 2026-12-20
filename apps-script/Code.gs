// สคริปต์ของ Google Sheet: รับข้อมูลจากหน้าเว็บ และส่งข้อมูลกลับ
// วิธีติดตั้งอยู่ใน README.md

const MIN_PIN = 8;

// แต่ละแท็บ: คอลัมน์ และคอลัมน์ที่ใช้เป็นกุญแจ
const TABLES = {
  subjects: { cols: ['id', 'name'], key: ['id'] },
  students: { cols: ['id', 'name'], key: ['id'] },
  enroll: { cols: ['subjectId', 'studentId', 'no', 'deleted'], key: ['subjectId', 'studentId'] },
  sessions: { cols: ['id', 'subjectId', 'date', 'period', 'closed'], key: ['id'] },
  attendance: { cols: ['sessionId', 'studentId', 'status', 'at'], key: ['sessionId', 'studentId'] },
  assignments: { cols: ['id', 'subjectId', 'seq', 'title', 'max'], key: ['id'] },
  scores: { cols: ['assignmentId', 'studentId', 'score', 'at'], key: ['assignmentId', 'studentId'] },
};

const OP_TABLE = {
  subject: 'subjects', student: 'students', enroll: 'enroll', unenroll: 'enroll',
  session: 'sessions', attendance: 'attendance', assignment: 'assignments', score: 'scores',
};

// ---------- เมนูในชีต ----------
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('เช็คชื่อ')
    .addItem('ตั้ง PIN ครู', 'setPin')
    .addItem('สร้าง/อัปเดตรายงาน', 'buildReports')
    .addToUi();
}

function setPin() {
  const ui = SpreadsheetApp.getUi();
  const res = ui.prompt('ตั้ง PIN ครู', 'อย่างน้อย ' + MIN_PIN + ' ตัว (ตัวเลขหรือตัวอักษร)', ui.ButtonSet.OK_CANCEL);
  if (res.getSelectedButton() !== ui.Button.OK) return;
  const pin = res.getResponseText().trim();
  if (pin.length < MIN_PIN) return ui.alert('PIN สั้นเกินไป ยังไม่ได้บันทึก');
  PropertiesService.getScriptProperties().setProperty('PIN', pin);
  ui.alert('บันทึก PIN แล้ว');
}

// ---------- รับคำขอจากหน้าเว็บ ----------
function doPost(e) {
  try {
    const req = JSON.parse(e.postData.contents);
    const pin = PropertiesService.getScriptProperties().getProperty('PIN');
    if (!pin) return reply({ ok: false, error: 'ยังไม่ได้ตั้ง PIN ในชีต' });
    if (req.pin !== pin) {
      Utilities.sleep(1500); // ชะลอการเดา PIN
      return reply({ ok: false, error: 'PIN ไม่ถูกต้อง' });
    }
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      const applied = applyOps(req.ops || []);
      SpreadsheetApp.flush();
      return reply({ ok: true, applied: applied, data: req.pull ? readAll() : null });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return reply({ ok: false, error: String((err && err.message) || err) });
  }
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function sheetFor(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    const head = TABLES[name].cols.concat('ts');
    sh.getRange(1, 1, 1, head.length).setValues([head]);
    sh.setFrozenRows(1);
  }
  return sh;
}

function readRows(name) {
  const sh = sheetFor(name);
  const last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, TABLES[name].cols.length + 1).getValues();
}

// เขียนทับทีละแถวตามกุญแจ: ข้อมูลที่ใหม่กว่า (ts) ชนะ ส่งซ้ำกี่ครั้งก็ไม่เกิดแถวซ้ำ
function applyOps(ops) {
  const byTable = {};
  ops.forEach(function (op) {
    const table = OP_TABLE[op.type];
    if (table) (byTable[table] = byTable[table] || []).push(op);
  });

  Object.keys(byTable).forEach(function (name) {
    const def = TABLES[name];
    const width = def.cols.length + 1;
    const rows = readRows(name);
    const keyOf = function (row) {
      return JSON.stringify(def.key.map(function (k) { return String(row[def.cols.indexOf(k)]); }));
    };
    const index = {};
    rows.forEach(function (row, i) { index[keyOf(row)] = i; });

    byTable[name].forEach(function (op) {
      const data = Object.assign({}, op.data);
      if (name === 'enroll') data.deleted = op.type === 'unenroll' ? 1 : 0;
      const row = def.cols.map(function (c) {
        const v = data[c];
        if (v === null || v === undefined) return '';
        return typeof v === 'boolean' ? (v ? 1 : 0) : v;
      }).concat(Number(op.ts) || 0);
      const key = keyOf(row);
      const i = index[key];
      if (i === undefined) {
        index[key] = rows.push(row) - 1;
        return;
      }
      const old = rows[i];
      // ปิดรอบแล้วถือว่าปิดเสมอ แม้อีกเครื่องจะเปิดรอบเดียวกันทีหลัง
      const closedAt = def.cols.indexOf('closed');
      const closed = closedAt >= 0 && (Number(old[closedAt]) === 1 || Number(row[closedAt]) === 1);
      if (row[width - 1] >= Number(old[width - 1])) rows[i] = row;
      if (closed) rows[i][closedAt] = 1;
    });

    if (!rows.length) return;
    const range = sheetFor(name).getRange(2, 1, rows.length, width);
    // ตั้งเป็นข้อความ กันชีตแปลงวันที่เอง และกันชื่อที่ขึ้นต้นด้วย = กลายเป็นสูตร
    range.setNumberFormat('@');
    range.setValues(rows);
  });

  return ops.map(function (op) { return op.opId; });
}

function readAll() {
  const out = {};
  Object.keys(TABLES).forEach(function (name) {
    out[name] = readRows(name).map(function (row) {
      const o = {};
      TABLES[name].cols.forEach(function (c, i) { o[c] = String(row[i]); });
      return o;
    });
  });
  return out;
}

// ---------- รายงานอ่านง่าย 1 แท็บต่อ 1 วิชา ----------
function buildReports() {
  const d = readAll();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const names = {};
  d.students.forEach(function (s) { names[s.id] = s.name; });
  const used = {};

  d.subjects.forEach(function (subject) {
    const sessions = {};
    d.sessions.forEach(function (s) { if (s.subjectId === subject.id) sessions[s.id] = true; });
    const works = d.assignments
      .filter(function (a) { return a.subjectId === subject.id; })
      .sort(function (a, b) { return Number(a.seq) - Number(b.seq); });
    const roster = d.enroll
      .filter(function (e) { return e.subjectId === subject.id && Number(e.deleted) !== 1 && names[e.studentId]; })
      .sort(function (a, b) { return (Number(a.no) || 1e9) - (Number(b.no) || 1e9); });

    const head = ['เลขที่', 'ชื่อ-นามสกุล', 'มา', 'ลา', 'ขาด', '% มาเรียน']
      .concat(works.map(function (a) { return 'ครั้งที่ ' + a.seq + (a.title ? ' ' + a.title : '') + ' (' + a.max + ')'; }))
      .concat('คะแนนรวม');

    const body = roster.map(function (e) {
      const count = { present: 0, leave: 0, absent: 0 };
      d.attendance.forEach(function (r) {
        if (r.studentId === e.studentId && sessions[r.sessionId] && r.status) count[r.status]++;
      });
      const total = count.present + count.leave + count.absent;
      let sum = 0;
      const scores = works.map(function (a) {
        const hit = d.scores.filter(function (s) { return s.assignmentId === a.id && s.studentId === e.studentId; })[0];
        if (!hit || hit.score === '') return '';
        sum += Number(hit.score);
        return Number(hit.score);
      });
      return [e.no, names[e.studentId], count.present, count.leave, count.absent,
        total ? Math.round((count.present * 100) / total) : ''].concat(scores, sum);
    });

    let title = ('รายงาน ' + subject.name).replace(/[\[\]*?\/\\:]/g, ' ').slice(0, 90);
    while (used[title]) title += ' (2)';
    used[title] = true;
    const sh = ss.getSheetByName(title) || ss.insertSheet(title);
    sh.clear();
    const table = [head].concat(body);
    const range = sh.getRange(1, 1, table.length, head.length);
    sh.getRange(1, 1, table.length, 2).setNumberFormat('@');
    sh.getRange(1, 1, 1, head.length).setNumberFormat('@').setFontWeight('bold');
    range.setValues(table);
    sh.setFrozenRows(1);
    sh.setFrozenColumns(2);
  });
}
