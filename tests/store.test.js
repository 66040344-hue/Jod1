const test = require('node:test');
const assert = require('node:assert');
const Store = require('../js/store.js');

function memory() {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
}

function setup() {
  const storage = memory();
  const store = Store.create(storage);
  const math = store.addSubject('คณิต');
  store.addStudent(math.id, { name: 'เด็กชายก้อง ใจดี', no: 1 });
  store.addStudent(math.id, { name: 'เด็กหญิงแก้ว มีสุข', no: 2 });
  const [a, b] = store.roster(math.id);
  return { storage, store, math, a, b };
}

test('อ่านรายชื่อ: มีหัวตาราง มีบรรทัดหัวเรื่อง และแยกคอลัมน์นามสกุล', () => {
  assert.deepStrictEqual(Store.parseRoster([['รายชื่อ ม.1'], ['เลขที่', 'ชื่อ-นามสกุล'], [1, 'ก้อง  ใจดี'], ['', '']]), [{ no: 1, name: 'ก้อง ใจดี' }]);
  assert.deepStrictEqual(Store.parseRoster([['ลำดับ', 'คำนำหน้า', 'ชื่อ', 'นามสกุล'], [2, 'ด.ญ.', 'แก้ว', 'มีสุข']]), [{ no: 2, name: 'ด.ญ. แก้ว มีสุข' }]);
  assert.deepStrictEqual(Store.parseRoster([[3, 'ขวัญ ดี']]), [{ no: 3, name: 'ขวัญ ดี' }]);
  const full = [{ no: 1, name: 'เด็กชาย ก้อง ใจดี' }];
  assert.deepStrictEqual(Store.parseRoster([['เลขที่', 'ชื่อ-นามสกุล', '', ''], [1, 'เด็กชาย', 'ก้อง', 'ใจดี']]), full);
  assert.deepStrictEqual(Store.parseRoster([['เลขที่', 'ชื่อ - สกุล'], [1, 'เด็กชาย', 'ก้อง', 'ใจดี']]), full);
  assert.deepStrictEqual(Store.parseRoster([['เลขที่', 'ชื่อ', '', 'นามสกุล'], [1, 'เด็กชาย', 'ก้อง', 'ใจดี']]), full);
});

test('นำเข้าข้ามวิชา: ชื่อเดียวกันใช้รหัสเดิม และนำเข้าซ้ำไม่เกิดคนซ้ำ', () => {
  const { store, a } = setup();
  const thai = store.addSubject('ไทย');
  const plan = store.planImport(thai.id, [{ no: 5, name: 'ด.ช. ก้อง ใจดี' }, { no: 6, name: 'คนใหม่ จริง' }]);
  assert.deepStrictEqual(plan.map((p) => p.kind), ['same', 'new']);
  store.applyImport(thai.id, plan);
  assert.strictEqual(store.roster(thai.id)[0].id, a.id);
  const again = store.planImport(thai.id, [{ no: null, name: 'ก้อง ใจดี' }]);
  assert.strictEqual(again[0].kind, 'existing');
  store.applyImport(thai.id, again);
  assert.strictEqual(store.roster(thai.id).length, 2);
  assert.strictEqual(store.roster(thai.id)[0].no, 5);
});

test('ชื่อซ้ำสองคนในไฟล์เดียวกันต้องได้คนละรหัส', () => {
  const { store } = setup();
  const s = store.addSubject('วิทย์');
  store.applyImport(s.id, store.planImport(s.id, [{ no: 1, name: 'สม ชาย' }, { no: 2, name: 'สม ชาย' }]));
  assert.strictEqual(new Set(store.roster(s.id).map((x) => x.id)).size, 2);
});

test('เช็คชื่อ: สแกนซ้ำเตือน ปิดรอบตั้งขาด คนมาทีหลังแก้เป็นมา', () => {
  const { store, math, a, b } = setup();
  const s = store.openSession(math.id, '2026-12-21', '');
  store.setAttendance(s.id, a.id, 'leave');
  assert.strictEqual(store.closeSession(s.id), 1);
  assert.strictEqual(s.records[a.id].status, 'leave');
  assert.strictEqual(s.records[b.id].status, 'absent');
  assert.deepStrictEqual(store.scanAttendance(s.id, b.id), { result: 'ok', prev: 'absent' });
  assert.strictEqual(store.scanAttendance(s.id, b.id).result, 'duplicate');
  assert.strictEqual(store.scanAttendance(s.id, 'SXXXX').result, 'not-enrolled');
  assert.strictEqual(store.openSession(math.id, '2026-12-21', '').id, s.id);
});

test('คะแนน: แยกครั้ง ตรวจช่วง และแก้ได้', () => {
  const { store, math, a } = setup();
  const one = store.addAssignment(math.id, 'ใบงาน', 10);
  const two = store.addAssignment(math.id, '', 20);
  assert.deepStrictEqual([one.seq, two.seq], [1, 2]);
  assert.throws(() => store.setScore(one.id, a.id, 11));
  assert.throws(() => store.setScore(one.id, a.id, ''));
  store.setScore(one.id, a.id, 0);
  store.setScore(one.id, a.id, '7.5');
  assert.strictEqual(one.scores[a.id].score, 7.5);
  assert.strictEqual(two.scores[a.id], undefined);
});

test('รีเว็บแล้วข้อมูลและคิวยังอยู่ แก้ซ้ำไม่ทำให้คิวโต', () => {
  const { storage, store, math, a } = setup();
  const s = store.openSession(math.id, '2026-12-21', '');
  store.setAttendance(s.id, a.id, 'present');
  const n = store.pending();
  store.setAttendance(s.id, a.id, 'leave');
  assert.strictEqual(store.pending(), n);
  const reloaded = Store.create(storage);
  assert.strictEqual(reloaded.pending(), n);
  assert.strictEqual(reloaded.state.sessions[s.id].records[a.id].status, 'leave');
});

test('QR และไฟล์สำรอง', () => {
  const { store, a } = setup();
  assert.strictEqual(Store.fromQr(Store.toQr(a.id)), a.id);
  assert.strictEqual(Store.fromQr('https://example.com'), null);
  const other = Store.create(memory());
  other.importJson(store.exportJson());
  assert.strictEqual(other.student(a.id).name, a.name);
  assert.throws(() => other.importJson('{"x":1}'));
});

test('รายงานสรุป: นับเฉพาะรอบที่ปิด คำนวณอัตราเข้าเรียน ค้างงาน และคะแนนรวม', () => {
  const { store, math, a, b } = setup();
  const s1 = store.openSession(math.id, '2026-01-05', '1');
  store.setAttendance(s1.id, a.id, 'present');
  store.closeSession(s1.id); // b ถูกปิดเป็นขาด
  const s2 = store.openSession(math.id, '2026-01-06', '1');
  store.setAttendance(s2.id, a.id, 'leave');
  store.setAttendance(s2.id, b.id, 'present'); // รอบนี้ยังไม่ปิด ต้องไม่ถูกนับ
  const w1 = store.addAssignment(math.id, 'ก', 10);
  store.addAssignment(math.id, 'ข', 10);
  store.setScore(w1.id, a.id, 8);

  const r = store.report(math.id);
  assert.strictEqual(r.sessions, 1);
  assert.strictEqual(r.maxTotal, 20);
  const [ra, rb] = r.students;
  assert.deepStrictEqual([ra.present, ra.absent, ra.rate], [1, 0, 1]);
  assert.deepStrictEqual([rb.absent, rb.rate, rb.watch], [1, 0, true]);
  assert.deepStrictEqual([ra.submitted, ra.missing, ra.total, ra.scorePct], [1, 1, 8, 0.4]);
  assert.strictEqual(rb.missing, 2);
  assert.strictEqual(r.avgRate, 0.5);
  assert.deepStrictEqual(r.byAssignment.map((x) => [x.submitted, x.avg]), [[1, 8], [0, null]]);
});

test('รายงานสรุป: ยังไม่มีข้อมูลต้องไม่ติดตามใคร', () => {
  const { store, math } = setup();
  const r = store.report(math.id);
  assert.strictEqual(r.avgRate, null);
  assert.ok(r.students.every((x) => x.rate === null && !x.watch));
});
