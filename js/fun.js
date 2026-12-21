// ลูกเล่น: เสียงเป็ด ประกายตอนกด พลุตอนครบ
(function () {
  'use strict';

  // ธีมทางการไม่มีประกายและพลุ
  const still = () => document.body.classList.contains('theme-formal') || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let audio = null;

  function quack() {
    navigator.vibrate?.(30);
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    audio.resume();
    [0, 0.17].forEach((delay) => {
      const t = audio.currentTime + delay;
      const osc = audio.createOscillator();
      const filter = audio.createBiquadFilter();
      const gain = audio.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(520, t);
      osc.frequency.exponentialRampToValueAtTime(240, t + 0.13);
      filter.type = 'bandpass';
      filter.frequency.value = 1100;
      filter.Q.value = 2;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.exponentialRampToValueAtTime(0.35, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(filter).connect(gain).connect(audio.destination);
      osc.start(t);
      osc.stop(t + 0.15);
    });
  }

  function particle(text, className, x, y, frames, duration) {
    const el = document.createElement('i');
    el.className = className;
    el.textContent = text;
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    document.body.append(el);
    el.animate(frames, { duration, easing: 'cubic-bezier(.15,.7,.4,1)', fill: 'forwards' }).onfinish = () => el.remove();
  }

  // ประกายเล็กๆ พุ่งออกจากปุ่มที่กด
  function burst(target, symbol) {
    if (still() || !target) return;
    const r = target.getBoundingClientRect();
    for (let i = 0; i < 6; i++) {
      const angle = (Math.PI * 2 * i) / 6 + Math.random();
      particle(symbol, 'spark', r.left + r.width / 2, r.top + r.height / 2, [
        { transform: 'translate(-50%,-50%) scale(.4)', opacity: 1 },
        { transform: `translate(${Math.cos(angle) * 46}px, ${Math.sin(angle) * 46 - 16}px) scale(1.2)`, opacity: 0 },
      ], 650);
    }
  }

  const COLORS = ['#ffa6c9', '#ffd93d', '#8fd3ee', '#ff7aa8', '#8fdcae'];

  function confetti() {
    if (still()) return;
    for (let i = 0; i < 70; i++) {
      const x = Math.random() * innerWidth;
      const el = [
        { transform: 'translateY(0) rotate(0)', opacity: 1 },
        { transform: `translate(${Math.random() * 120 - 60}px, ${innerHeight + 40}px) rotate(${Math.random() * 900}deg)`, opacity: 0.8 },
      ];
      particle('', `confetti c${i % COLORS.length}`, x, -20, el, 1600 + Math.random() * 1600);
    }
    quack();
  }

  window.Fun = { quack, burst, confetti };
})();
