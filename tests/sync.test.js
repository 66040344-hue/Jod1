const test = require('node:test');
const assert = require('node:assert');
const Store = require('../js/store.js');
const Sync = require('../js/sync.js');
const fakeSheet = require('./fake-sheet.js');

const PIN = 'test-pin-1234';
const URL_OK = 'https://script.google.com/macros/s/abc/exec';

function device(server, clock = () => Date.now()) {
  const m = new Map();
  const storage = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  const store = Store.create(storage, clock);
  const net = { online: true };
  const fetchFn = (...a) => (net.online ? server.fetch(...a) : Promise.reject(new TypeError('offline')));
  const sync = Sync.create({ store, storage, fetchFn });
  return { store, sync, net };
}

function seed(store) {
  const subject = store.addSubject('คณิต');
  store.addStudent(subject.id, { name: '=ก้อง ใจดี', no: 1 });
  store.addStudent(subject.id, { name: 'แก้ว มีสุข', no: 2 });
  const [a, b] = store.roster(subject.id);
  const session = store.openSession(subject.id, '2026-12-21', '');
  store.scanAttendance(session.id, a.id);
  store.closeSession(session.id);
  const work = store.addAssignment(subject.id, 'ใบงาน', 10);
  store.setScore(work.id, a.id, 8);
  return { subject, a, b, session, work };
}

test('เครื่องที่สองได้ข้อมูลครบเหมือนเครื่องแรก', async () => {
  const server = fakeSheet(PIN);
  const one = device(server);
  const x = seed(one.store);
  await one.sync.connect(URL_OK, PIN);
  assert.strictEqual(one.store.pending(), 0);

  const two = device(server);
  await two.sync.connect(URL_OK, PIN);
  assert.deepStrictEqual(two.store.roster(x.subject.id), one.store.roster(x.subject.id));
  assert.deepStrictEqual(two.store.state.sessions[x.session.id], one.store.state.sessions[x.session.id]);
  assert.deepStrictEqual(two.store.state.assignments[x.work.id], one.store.state.assignments[x.work.id]);
});

test('ออฟไลน์แล้วคิวไม่หาย ส่งซ้ำไม่เกิดแถวซ้ำ การลบส่งต่อได้', async () => {
  const server = fakeSheet(PIN);
  const one = device(server);
  const x = seed(one.store);
  await one.sync.connect(URL_OK, PIN);

  one.net.online = false;
  one.store.setScore(x.work.id, x.a.id, null);
  one.store.removeFromSubject(x.subject.id, x.b.id);
  await one.sync.flush();
  assert.strictEqual(one.store.pending(), 2);
  assert.ok(one.sync.status().error);

  one.net.online = true;
  await one.sync.flush(true);
  one.store.requeueAll();
  await one.sync.flush(true);
  assert.strictEqual(one.store.pending(), 0);
  assert.strictEqual(server.sheets.get('scores').cells.length, 2);
  assert.strictEqual(server.sheets.get('enroll').cells.length, 3);

  const two = device(server);
  await two.sync.connect(URL_OK, PIN);
  assert.strictEqual(two.store.roster(x.subject.id).length, 1);
  assert.deepStrictEqual(two.store.state.assignments[x.work.id].scores, {});
  one.sync.disconnect();
});

test('PIN ผิดเชื่อมไม่ได้ และไม่มีข้อมูลเข้าชีต', async () => {
  const server = fakeSheet(PIN);
  const one = device(server);
  seed(one.store);
  await assert.rejects(one.sync.connect(URL_OK, 'wrong'), /PIN/);
  assert.strictEqual(server.sheets.size, 0);
  assert.strictEqual(one.sync.status().connected, false);
});

test('ข้อมูลเก่าไม่ทับข้อมูลใหม่ และรายการที่รอส่งไม่ถูกชีตทับ', async () => {
  const server = fakeSheet(PIN);
  let time = 1000;
  const one = device(server, () => time);
  const x = seed(one.store);
  await one.sync.connect(URL_OK, PIN);
  const two = device(server, () => time);
  await two.sync.connect(URL_OK, PIN);

  time = 3000;
  two.store.setScore(x.work.id, x.a.id, 9);
  await two.sync.flush();
  time = 2000;
  one.store.setScore(x.work.id, x.a.id, 5);
  await one.sync.flush(true);
  assert.strictEqual(one.store.state.assignments[x.work.id].scores[x.a.id].score, 9);

  one.net.online = false;
  time = 4000;
  one.store.setScore(x.work.id, x.a.id, 6);
  one.store.applyRemote(JSON.parse(server.post(JSON.stringify({ pin: PIN, pull: true }))).data);
  assert.strictEqual(one.store.state.assignments[x.work.id].scores[x.a.id].score, 6);
  one.sync.disconnect();
});

test('รายงานสรุปมาเรียนและคะแนนรวม', async () => {
  const server = fakeSheet(PIN);
  const one = device(server);
  seed(one.store);
  await one.sync.connect(URL_OK, PIN);
  server.context.buildReports();
  const rows = server.sheets.get('รายงาน คณิต').cells;
  assert.deepStrictEqual(rows[1], ['1', '=ก้อง ใจดี', 1, 0, 0, 100, 8, 8]);
  assert.deepStrictEqual(rows[2], ['2', 'แก้ว มีสุข', 0, 0, 1, 0, '', 0]);
});
