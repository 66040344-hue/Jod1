const test = require('node:test');
const assert = require('node:assert');
const Rank = require('../js/rank.js');

test('แรงค์: ตามจำนวนครั้งที่มา', () => {
  assert.strictEqual(Rank.forCount(0), null);
  assert.strictEqual(Rank.forCount(1).name, 'Bronze');
  assert.strictEqual(Rank.forCount(5).name, 'Silver');
  assert.strictEqual(Rank.forCount(6).name, 'Gold');
  assert.strictEqual(Rank.forCount(200).level, 10);
  assert.strictEqual(Rank.TIERS.length, 10);
});

test('ชื่อบนบอร์ด: ตัดคำนำหน้าและนามสกุล', () => {
  assert.strictEqual(Rank.firstName('เด็กชายก้อง ใจดี'), 'ก้อง');
  assert.strictEqual(Rank.firstName('เด็กหญิง แก้ว มีสุข'), 'แก้ว');
  assert.strictEqual(Rank.firstName('ด.ญ. ขวัญ ดี'), 'ขวัญ');
  assert.strictEqual(Rank.firstName('นางสาวมะลิ'), 'มะลิ');
  assert.strictEqual(Rank.firstName('ขวัญ'), 'ขวัญ');
});

test('ป้ายแรงค์: วาด SVG ได้ครบทุกระดับ', () => {
  for (let n = 1; n <= 10; n++) assert.match(Rank.badge(Rank.TIERS.map((t, i) => ({ level: i + 1, ...t }))[n - 1]), /<svg/);
});
