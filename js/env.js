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

  // ธีมหน้าตา: cute (ค่าเริ่มต้น) หรือ formal ใช้ได้เฉพาะ dev ระหว่างทดลอง
  const THEME_KEY = 'classcheck.theme';
  const theme = () => (dev && storage.getItem(THEME_KEY) === 'formal' ? 'formal' : 'cute');
  function setTheme(name) {
    if (!dev) return;
    storage.setItem(THEME_KEY, name === 'formal' ? 'formal' : 'cute');
    document.body.classList.toggle('theme-formal', theme() === 'formal');
  }
  if (dev) document.body.classList.toggle('theme-formal', theme() === 'formal');

  window.Env = { dev, storage, key: (k) => (dev ? PREFIX : '') + k, theme, setTheme };
})();
