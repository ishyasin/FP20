// FP10 Manager 4 by ED&G™ — "Serial stream" backdrop for the sign-in and
// sign-up pages (full screen) and the home hero (sized to its box): columns of FP10 serial numbers drift down, and now and then
// one lights up green as verified.
(function () {
  const cv = document.getElementById('scene');
  if (!cv || !cv.getContext) return;
  const cx = cv.getContext('2d');
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let W = 0, H = 0, cols = [];
  const rnd = (a, b) => a + Math.random() * (b - a);
  const serial = () => String(41417960000 + Math.floor(Math.random() * 900000)).padStart(11, '0');

  function build() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = cv.clientWidth || innerWidth; H = cv.clientHeight || innerHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cols = [];
    const cw = W < 700 ? 118 : 132;
    for (let x = 10; x < W; x += cw) {
      const items = [];
      for (let y = -H; y < H; y += 26) items.push({ y, s: serial(), lit: Math.random() < 0.02 ? rnd(0.2, 2.5) : 0 });
      cols.push({ x, sp: rnd(12, 34), items });
    }
  }

  function draw(dt) {
    const g = cx.createRadialGradient(W * 0.7, H * 0.4, 0, W * 0.7, H * 0.4, Math.max(W, H));
    g.addColorStop(0, '#15305a'); g.addColorStop(0.6, '#0f1b33'); g.addColorStop(1, '#081226');
    cx.fillStyle = g; cx.fillRect(0, 0, W, H);
    cx.font = '13px Consolas, "Cascadia Mono", monospace';
    for (const c of cols) {
      for (const it of c.items) {
        it.y += c.sp * dt;
        if (it.y > H + 20) { it.y -= H * 2; it.s = serial(); it.lit = 0; }
        if (it.lit === 0 && Math.random() < 0.00012) it.lit = 0.01;
        if (it.lit > 0) it.lit = Math.min(it.lit + dt * 0.5, 3);
        const fade = Math.min(1, Math.max(0, (it.y / H) * 1.2)) * (1 - Math.max(0, (it.y - H * 0.8) / (H * 0.2)));
        if (it.lit > 0 && it.lit < 3) {
          const k = it.lit < 1.5 ? it.lit / 1.5 : (3 - it.lit) / 1.5;
          cx.fillStyle = `rgba(76,175,80,${0.15 + 0.85 * k})`;
          cx.shadowColor = '#4caf50'; cx.shadowBlur = 14 * k;
          cx.fillText(it.s + ' ✓', c.x, it.y);
          cx.shadowBlur = 0;
        } else {
          cx.fillStyle = `rgba(127,214,222,${0.08 + 0.22 * fade})`;
          cx.fillText(it.s, c.x, it.y);
        }
      }
    }
  }

  build();
  let resizeTimer;
  addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { build(); if (reduce) draw(0); }, 150); });
  if (reduce) { draw(0); return; }
  let last = performance.now();
  (function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!document.hidden) draw(dt);
    requestAnimationFrame(loop);
  })(last);
})();
