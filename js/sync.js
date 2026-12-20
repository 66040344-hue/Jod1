// ส่งคิวขึ้น Google Sheets เบื้องหลัง และดึงข้อมูลล่าสุดกลับมา
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Sync = factory();
})(this, function () {
  'use strict';

  const CONFIG = 'classcheck.sync';
  const BATCH = 400;

  function create({ store, storage, fetchFn, onStatus = () => {}, onData = () => {} }) {
    let busy = false;
    let again = false;
    let wantPull = false;
    let timer = null;
    let fails = 0;
    let error = '';

    const config = () => JSON.parse(storage.getItem(CONFIG) || 'null');
    const status = () => ({ connected: !!config(), busy, pending: store.pending(), error });
    const report = () => onStatus(status());

    async function call(cfg, body) {
      const ctrl = new AbortController();
      const limit = setTimeout(() => ctrl.abort(), 45000);
      try {
        // ส่งเป็นข้อความธรรมดา เบราว์เซอร์จะได้ไม่ส่งคำขอตรวจ CORS ที่ Apps Script ไม่รองรับ
        const res = await fetchFn(cfg.url, {
          method: 'POST',
          body: JSON.stringify({ pin: cfg.pin, ...body }),
          signal: ctrl.signal,
        });
        const out = await res.json().catch(() => {
          throw new Error('ลิงก์สคริปต์ไม่ถูกต้อง หรือยังไม่ได้ตั้งให้ "ทุกคน" เข้าถึง');
        });
        if (!out.ok) throw new Error(out.error || 'ชีตตอบกลับผิดพลาด');
        return out;
      } finally {
        clearTimeout(limit);
      }
    }

    async function flush(pull = false) {
      const cfg = config();
      wantPull = wantPull || pull;
      if (!cfg) return report();
      if (busy) { again = true; return; }
      busy = true;
      clearTimeout(timer);
      report();
      try {
        do {
          again = false;
          const ops = store.outbox(BATCH);
          const pullNow = wantPull && ops.length === store.pending();
          if (!ops.length && !pullNow) break;
          const out = await call(cfg, { ops, pull: pullNow });
          store.ack(ops.filter((o) => out.applied.includes(o.opId)));
          if (pullNow) {
            wantPull = false;
            if (store.applyRemote(out.data)) onData();
          }
          report();
        } while (again || wantPull || store.pending());
        fails = 0;
        error = '';
      } catch (e) {
        // ข้อมูลยังอยู่ในคิว ลองใหม่โดยเว้นช่วงนานขึ้นเรื่อย ๆ
        error = e.name === 'AbortError' || e.name === 'TypeError' ? 'ติดต่อชีตไม่ได้' : e.message;
        fails++;
        timer = setTimeout(() => flush(), Math.min(60000, 2000 * 2 ** fails));
      } finally {
        busy = false;
        report();
      }
    }

    // รอแป๊บเดียวเพื่อรวมการสแกนติด ๆ กันเป็นคำขอเดียว
    function schedule() {
      report();
      if (!config() || busy) { again = true; return; }
      clearTimeout(timer);
      timer = setTimeout(() => flush(), 800);
    }

    async function connect(url, pin) {
      url = String(url).trim();
      pin = String(pin).trim();
      if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(url))
        throw new Error('ลิงก์ต้องขึ้นต้นด้วย https://script.google.com และลงท้ายด้วย /exec');
      await call({ url, pin }, { ops: [], pull: false });
      storage.setItem(CONFIG, JSON.stringify({ url, pin }));
      store.requeueAll();
      await flush(true);
    }

    function disconnect() {
      storage.removeItem(CONFIG);
      clearTimeout(timer);
      error = '';
      report();
    }

    return { flush, schedule, connect, disconnect, status };
  }

  return { create };
});
