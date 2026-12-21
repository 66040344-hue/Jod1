// แรงค์การมาเรียน 10 ระดับ + ป้ายกราฟิก (ใช้กับบอร์ดจอใหญ่)
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Rank = factory();
})(this, function () {
  'use strict';

  // min = จำนวนครั้งที่มาเรียนสะสมขั้นต่ำของแรงค์นั้น (ปรับเลขได้ตามจำนวนคาบของเทอม)
  const TIERS = [
    { name: 'Bronze',   min: 1,  a: '#e8a96a', b: '#8a4b12' },
    { name: 'Silver',   min: 3,  a: '#eef2f6', b: '#8a95a3' },
    { name: 'Gold',     min: 6,  a: '#ffe27a', b: '#d19a00' },
    { name: 'Platinum', min: 10, a: '#b6f5ee', b: '#2fa89d' },
    { name: 'Emerald',  min: 15, a: '#7dffb0', b: '#0b8a43' },
    { name: 'Sapphire', min: 20, a: '#8cc1ff', b: '#1b4fc4' },
    { name: 'Ruby',     min: 25, a: '#ff8a9a', b: '#b0132b' },
    { name: 'Amethyst', min: 30, a: '#d9a8ff', b: '#6b2bc4' },
    { name: 'Diamond',  min: 36, a: '#c8fbff', b: '#3a8dff' },
    { name: 'Legend',   min: 42, a: '#ffd34d', b: '#ff2f92' },
  ];

  // คืน { level 1..10, name, min, ... } ของแรงค์ที่ได้เมื่อมาแล้ว count ครั้ง (count < 1 = ยังไม่มีแรงค์)
  function forCount(count) {
    let i = -1;
    TIERS.forEach((t, k) => { if (count >= t.min) i = k; });
    return i < 0 ? null : { level: i + 1, ...TIERS[i] };
  }

  // ตัดคำนำหน้าและนามสกุล เหลือแต่ชื่อต้น
  function firstName(full) {
    const s = String(full ?? '').replace(/\s+/g, ' ').trim();
    const bare = s.replace(/^(เด็กชาย|เด็กหญิง|ด\.\s?ช\.|ด\.\s?ญ\.|นางสาว|น\.\s?ส\.|นาย|นาง)\s*/, '');
    return bare.split(' ')[0] || s;
  }

  let uid = 0;
  function badge(rank) {
    const id = 'rk' + uid++;
    const wings = rank.level >= 4
      ? `<path d="M22 44C8 40 4 28 2 18c10 2 18 8 22 16zM98 44c14-4 18-16 20-26-10 2-18 8-22 16z" fill="url(#${id})" opacity=".85"/>` : '';
    const crown = rank.level === 10
      ? `<path d="M42 12l8 9 10-14 10 14 8-9-3 16H45z" fill="#fff3b0" stroke="#ff8a00" stroke-width="2" stroke-linejoin="round"/>` : '';
    const gemCount = Math.min(5, Math.ceil(rank.level / 2));
    const gems = Array.from({ length: gemCount }, (_, i) =>
      `<circle cx="${60 + (i - (gemCount - 1) / 2) * 11}" cy="98" r="3.4" fill="#fff"/>`).join('');
    return `<svg class="rank-badge" viewBox="0 0 120 120" role="img" aria-label="${rank.name}">
      <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${rank.a}"/><stop offset="1" stop-color="${rank.b}"/></linearGradient></defs>
      ${wings}
      <path d="M60 10l38 12v30c0 26-16 44-38 56C38 96 22 78 22 52V22z" fill="url(#${id})" stroke="#fff" stroke-width="3" stroke-linejoin="round"/>
      <path d="M60 20l29 9v23c0 20-12 34-29 44-17-10-29-24-29-44V29z" fill="rgba(0,0,0,.28)"/>
      <path d="M60 20l29 9v8L60 28 31 37v-8z" fill="rgba(255,255,255,.35)"/>
      <text x="60" y="76" text-anchor="middle" font-size="40" font-weight="800" fill="#fff" stroke="${rank.b}" stroke-width="1.5" paint-order="stroke" font-family="Fredoka, Prompt, sans-serif">${rank.level}</text>
      ${gems}${crown}
    </svg>`;
  }

  return { TIERS, forCount, firstName, badge };
});
