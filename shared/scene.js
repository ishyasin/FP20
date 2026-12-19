// Signatory Manager by ED&G™ — sign-in background: rising light.
// Small soft dots in teal and green drift slowly upwards on navy.
// It doesn't follow the mouse, and stays still if the person has asked
// their device for reduced motion.

const canvas = document.getElementById('scene');
if (canvas) {
  const ctx = canvas.getContext('2d');
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const dots = Array.from({ length: 170 }, () => ({
    x: rnd(), y: rnd(), r: 1.2 + rnd() * 3, sp: 0.006 + rnd() * 0.018, sw: rnd() * 6, g: rnd() < 0.3,
  }));
  let W = 0, H = 0;

  function size() {
    W = innerWidth; H = innerHeight;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * ratio); canvas.height = Math.round(H * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  function draw(t) {
    ctx.fillStyle = '#0f1b33';
    ctx.fillRect(0, 0, W, H);
    for (const d of dots) {
      const y = (((d.y - t * d.sp) % 1) + 1) % 1;
      const x = d.x + Math.sin(t * 0.3 + d.sw) * 0.01;
      const a = Math.min(1, y * 2.5);
      ctx.fillStyle = d.g ? `rgba(76,175,80,${a})` : `rgba(127,214,222,${a})`;
      ctx.beginPath(); ctx.arc(x * W, y * H, d.r, 0, Math.PI * 2); ctx.fill();
    }
  }

  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const t0 = performance.now();
  let raf = 0;
  function loop() { draw((performance.now() - t0) / 1000); raf = requestAnimationFrame(loop); }
  function start() { cancelAnimationFrame(raf); if (reduce.matches) draw(6); else loop(); }
  addEventListener('resize', () => { size(); if (reduce.matches) draw(6); });
  reduce.addEventListener('change', start);
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancelAnimationFrame(raf); else start(); });
  size();
  start();
}
