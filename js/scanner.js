// กล้อง + อ่าน QR แบบต่อเนื่อง พร้อมเสียงและการสั่น
(function () {
  'use strict';

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let stream = null;
  let timer = null;
  let audio = null;
  let paused = false;
  let token = 0;
  const seen = new Map();

  function beep(ok) {
    navigator.vibrate?.(ok ? 80 : [60, 60, 60]);
    if (!audio) return;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = ok ? 1100 : 300;
    gain.gain.value = 0.2;
    osc.connect(gain).connect(audio.destination);
    osc.start();
    osc.stop(audio.currentTime + (ok ? 0.12 : 0.3));
  }

  async function start(video, onCode) {
    stop();
    const mine = token;
    if (!navigator.mediaDevices?.getUserMedia)
      throw new Error('เบราว์เซอร์เปิดกล้องไม่ได้ (ต้องเปิดผ่าน https หรือ localhost)');
    // สร้างเสียงตอนครูกดปุ่ม ไม่อย่างนั้น iPhone จะไม่ยอมให้เล่น
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    audio.resume();
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    if (mine !== token) return s.getTracks().forEach((t) => t.stop());
    stream = s;
    video.srcObject = s;
    await video.play();
    paused = false;

    const tick = () => {
      if (mine !== token) return;
      if (!paused && video.videoWidth) {
        const scale = Math.min(1, 640 / video.videoWidth);
        canvas.width = video.videoWidth * scale;
        canvas.height = video.videoHeight * scale;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const hit = window.jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
        if (hit?.data) {
          // บัตรที่ยังจ่ออยู่หน้ากล้องไม่นับซ้ำ
          const last = seen.get(hit.data) || 0;
          seen.set(hit.data, Date.now());
          if (Date.now() - last > 2500) onCode(hit.data);
        }
      }
      timer = setTimeout(tick, 120);
    };
    tick();
  }

  function stop() {
    token++;
    clearTimeout(timer);
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    seen.clear();
  }

  window.Scanner = {
    start, stop, beep,
    pause() { paused = true; },
    resume() {
      paused = false;
      const now = Date.now();
      for (const key of seen.keys()) seen.set(key, now);
    },
  };
})();
