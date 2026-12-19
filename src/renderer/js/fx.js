// Pixel-ember background effect (square particles drifting up, tinted by the accent color).
let rgb = '255,45,61';
export function setFxColor(hex) {
  const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(hex || '');
  if (m) rgb = `${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)}`;
}

export function startFx(canvas, enabled) {
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0;
  const resize = () => { W = canvas.width = innerWidth; H = canvas.height = innerHeight; };
  addEventListener('resize', resize); resize();
  const make = fresh => ({
    x: Math.random() * W, y: fresh ? Math.random() * H : H + 10,
    s: Math.random() * 3 + 1.5, vy: Math.random() * 0.45 + 0.15, vx: (Math.random() - 0.5) * 0.25,
    a: Math.random() * 0.55 + 0.15, ph: Math.random() * 6.28
  });
  const ps = Array.from({ length: 70 }, () => make(true));
  let t = 0;
  (function frame() {
    requestAnimationFrame(frame);
    ctx.clearRect(0, 0, W, H);
    if (!enabled() || document.hidden || !document.hasFocus() || document.body.classList.contains('gaming')) return;
    t += 0.02;
    for (const p of ps) {
      p.y -= p.vy; p.x += p.vx + Math.sin(t + p.ph) * 0.15;
      if (p.y < -10) Object.assign(p, make(false));
      const a = p.a * (0.6 + 0.4 * Math.sin(t * 2 + p.ph));
      ctx.fillStyle = `rgba(${rgb},${a * 0.25})`; ctx.fillRect(p.x - p.s, p.y - p.s, p.s * 3, p.s * 3);
      ctx.fillStyle = `rgba(${rgb},${a})`; ctx.fillRect(p.x, p.y, p.s, p.s);
    }
  })();
}
