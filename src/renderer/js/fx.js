// Ambient background: twinkling stars, shooting stars and rising pixel embers tinted by the accent color.
let rgb = '255,45,61';
export function setFxColor(hex) {
  const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(hex || '');
  if (m) rgb = `${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)}`;
}

export function startFx(canvas, enabled) {
  const ctx = canvas.getContext('2d');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let W = 0, H = 0, stars = [], shoot = null, next = 2;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const resize = () => {
    W = canvas.width = innerWidth; H = canvas.height = innerHeight;
    stars = Array.from({ length: Math.round(W * H / 2800) }, () => ({ x: rnd(0, W), y: rnd(0, H), s: Math.random() < 0.1 ? rnd(3, 4) : rnd(1.2, 2.4), v: rnd(3, 14), ph: rnd(0, 6.28), f: rnd(0.6, 2.2) }));
  };
  addEventListener('resize', resize); resize();
  const make = fresh => ({ x: rnd(0, W), y: fresh ? rnd(0, H) : H + 10, s: rnd(1.5, 4.5), vy: rnd(9, 36), a: rnd(0.15, 0.7), ph: rnd(0, 6.28) });
  const embers = Array.from({ length: 55 }, () => make(true));
  let t = 0, last = 0;
  (function frame(now = 0) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    ctx.clearRect(0, 0, W, H);
    if (!enabled() || reduced.matches || document.hidden || !document.hasFocus() || document.body.classList.contains('gaming')) return;
    t += dt;
    const light = document.documentElement.dataset.mode === 'light';
    for (const p of stars) {
      p.x -= p.v * dt; if (p.x < 0) p.x = W;
      ctx.fillStyle = `rgba(${light ? rgb : '235,228,255'},${0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * p.f + p.ph))})`;
      ctx.fillRect(p.x, p.y, p.s, p.s);
      if (p.s > 3) { ctx.fillRect(p.x - p.s, p.y + p.s / 2 - 0.5, p.s * 3, 1); ctx.fillRect(p.x + p.s / 2 - 0.5, p.y - p.s, 1, p.s * 3); }
    }
    for (const p of embers) {
      p.y -= p.vy * dt; p.x += Math.sin(t + p.ph) * 0.2;
      if (p.y < -10) Object.assign(p, make(false));
      const a = p.a * (0.6 + 0.4 * Math.sin(t * 2.4 + p.ph));
      ctx.fillStyle = `rgba(${rgb},${a * 0.22})`; ctx.fillRect(p.x - p.s, p.y - p.s, p.s * 3, p.s * 3);
      ctx.fillStyle = `rgba(${rgb},${a})`; ctx.fillRect(p.x, p.y, p.s, p.s);
    }
    if (!shoot && (next -= dt) <= 0) shoot = { x: rnd(W * 0.3, W), y: rnd(0, H * 0.4), life: 0 };
    if (shoot) {
      shoot.life += dt; shoot.x -= 620 * dt; shoot.y += 310 * dt;
      const g = ctx.createLinearGradient(shoot.x, shoot.y, shoot.x + 130, shoot.y - 65);
      g.addColorStop(0, `rgba(${light ? rgb : '255,255,255'},${Math.max(0, 1 - shoot.life)})`); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.strokeStyle = g; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(shoot.x, shoot.y); ctx.lineTo(shoot.x + 130, shoot.y - 65); ctx.stroke();
      if (shoot.life > 1) { shoot = null; next = rnd(1, 3.5); }
    }
  })();
}
