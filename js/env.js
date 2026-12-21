// แยกโหมดนักพัฒนาออกจากของจริง: หน้า dev.html ตั้ง window.DEV_MODE = true ไว้
// ข้อมูลในเครื่องของหน้านั้นจะแยกคนละชุดกับ index.html
(function () {
  'use strict';
  const PREFIX = 'dev.';
  const dev = window.DEV_MODE === true;

  const storage = dev ? {
    getItem: (k) => localStorage.getItem(PREFIX + k),
    setItem: (k, v) => localStorage.setItem(PREFIX + k, v),
    removeItem: (k) => localStorage.removeItem(PREFIX + k),
  } : localStorage;

  if (dev) {
    document.title = '[DEV] ' + document.title;
    document.body.classList.add('rwd'); // เลย์เอาต์แยกมือถือ/คอม ทดลองเฉพาะ dev
    const bar = document.createElement('div');
    bar.className = 'devbar';
    bar.textContent = 'โหมดนักพัฒนา · ข้อมูลแยกจากของจริง';
    document.body.prepend(bar);
  }

  window.Env = { dev, storage, key: (k) => (dev ? PREFIX : '') + k };
})();
