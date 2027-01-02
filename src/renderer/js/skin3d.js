// CSS-3D Minecraft player preview built from a skin PNG (+ optional cape). Drag to rotate.
const S = 9; // px per skin pixel

const load = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Image failed to load')); i.src = src; });

function cv(img, x, y, w, h, flip) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
  if (flip) { g.translate(w, 0); g.scale(-1, 1); }
  g.drawImage(img, x, y, w, h, 0, 0, w, h);
  return c;
}

// Box with the skin's UV layout. u,v = top-left of the box's texture block; mirror = left limb of a legacy 64x32 skin.
function box(img, u, v, w, h, d, { grow = 0, mirror = false, sc = 1 } = {}) {
  const el = document.createElement('div'); el.className = 'box';
  const W = (w + grow * 2) * S, H = (h + grow * 2) * S, D = (d + grow * 2) * S;
  el.style.width = W + 'px'; el.style.height = H + 'px';
  const F = (x, y, fw, fh, flip) => cv(img, x * sc, y * sc, fw * sc, fh * sc, !!flip !== mirror);
  const face = (canvas, fw, fh, tf) => {
    canvas.className = 'face'; canvas.style.width = fw + 'px'; canvas.style.height = fh + 'px';
    canvas.style.left = (W - fw) / 2 + 'px'; canvas.style.top = (H - fh) / 2 + 'px'; canvas.style.transform = tf;
    el.append(canvas);
  };
  const right = mirror ? [u + d + w, v + d] : [u, v + d];   // swap sides for mirrored limbs
  const left = mirror ? [u, v + d] : [u + d + w, v + d];
  face(F(u + d, v + d, w, h), W, H, `translateZ(${D / 2}px)`);                                   // front
  face(F(u + d + w + d, v + d, w, h), W, H, `rotateY(180deg) translateZ(${D / 2}px)`);            // back
  face(F(right[0], right[1], d, h), D, H, `rotateY(-90deg) translateZ(${W / 2}px)`);              // viewer-left side
  face(F(left[0], left[1], d, h), D, H, `rotateY(90deg) translateZ(${W / 2}px)`);                 // viewer-right side
  face(F(u + d, v, w, d), W, D, `rotateX(90deg) translateZ(${H / 2}px)`);                         // top
  face(F(u + d + w, v, w, d, false), W, D, `rotateX(-90deg) translateZ(${H / 2}px)`);             // bottom
  return el;
}

function place(el, x, y, z = 0) { el.style.left = x * S + 'px'; el.style.top = y * S + 'px'; el.style.transform = `translateZ(${z * S}px)`; return el; }

export async function buildPlayer(skinSrc, { slim = false, cape = null } = {}) {
  const img = await load(skinSrc);
  const sc = img.width / 64;
  if (img.width % 64 || (img.height !== img.width && img.height !== img.width / 2)) throw new Error('Unsupported skin size');
  const legacy = img.height === img.width / 2;
  const root = document.createElement('div'); root.className = 'mc3d';
  const aw = slim ? 3 : 4;
  const parts = [];
  const add = (u, v, w, h, d, x, y, o, ov) => {
    const b = place(box(img, u, v, w, h, d, { ...o, sc }), x - (o?.grow || 0), y - (o?.grow || 0));
    b.style.marginLeft = (-w / 2 * S) + 'px'; parts.push(b);
    return b;
  };
  // x = centre of the part measured from the centre of the body, y = its top measured from the top of the head
  const P = (u, v, w, h, d, x, y, o = {}) => add(u, v, w, h, d, x, y, o);
  P(0, 0, 8, 8, 8, 0, 0);                                   // head
  P(16, 16, 8, 12, 4, 0, 8);                                 // body
  P(40, 16, aw, 12, 4, -4 - aw / 2, 8);              // right arm (viewer left)
  P(legacy ? 40 : 32, legacy ? 16 : 48, aw, 12, 4, 4 + aw / 2, 8, { mirror: legacy });  // left arm
  P(0, 16, 4, 12, 4, -2, 20);                                // right leg
  P(legacy ? 0 : 16, legacy ? 16 : 48, 4, 12, 4, 2, 20, { mirror: legacy });           // left leg
  // overlay layers (hat, jacket, sleeves, pants) are only in 64x64 skins; hat also exists in legacy skins
  P(32, 0, 8, 8, 8, 0, 0, { grow: 0.9 });
  if (!legacy) {
    P(16, 32, 8, 12, 4, 0, 8, { grow: 0.45 });
    P(40, 32, aw, 12, 4, -4 - aw / 2, 8, { grow: 0.45 });
    P(48, 48, aw, 12, 4, 4 + aw / 2, 8, { grow: 0.45 });
    P(0, 32, 4, 12, 4, -2, 20, { grow: 0.45 });
    P(0, 48, 4, 12, 4, 2, 20, { grow: 0.45 });
  }
  const model = document.createElement('div'); model.className = 'box'; model.style.transformStyle = 'preserve-3d';
  model.style.left = '0'; model.style.top = -16 * S + 'px';
  for (const p of parts) model.append(p);

  if (cape) {
    const ci = await load(cape), k = ci.width >= 64 ? ci.width / 64 : 1;   // 22x17 capes use pixel units
    const c = cv(ci, k, k, 10 * k, 16 * k, false);
    c.className = 'plane'; c.style.width = 10 * S + 'px'; c.style.height = 16 * S + 'px';
    c.style.left = -5 * S + 'px'; c.style.top = 8 * S + 'px'; c.style.transformOrigin = '50% 0';
    c.style.transform = `translateZ(${-2.4 * S}px) rotateY(180deg) rotateX(5deg)`;
    model.append(c);
  }
  root.append(model);
  return root;
}

// Wires drag-to-rotate (and a slow auto-spin until the user touches it).
export function spin(stage, node) {
  let ry = -28, rx = -8, drag = false, lx = 0, ly = 0, auto = true;
  const apply = () => { node.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg)`; };
  stage.onpointerdown = e => { drag = true; auto = false; cleanup(); lx = e.clientX; ly = e.clientY; stage.setPointerCapture(e.pointerId); };
  stage.onpointermove = e => { if (!drag) return; ry += (e.clientX - lx) * 0.8; rx = Math.max(-60, Math.min(60, rx - (e.clientY - ly) * 0.5)); lx = e.clientX; ly = e.clientY; apply(); };
  stage.onpointerup = () => { drag = false; };
  let frame = 0;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const observer = new MutationObserver(sync);
  function cleanup() {
    cancelAnimationFrame(frame);
    observer.disconnect();
    reduced.removeEventListener('change', sync);
  }
  function sync() {
    cancelAnimationFrame(frame);
    if (!node.isConnected || !auto) return cleanup();
    if (!reduced.matches && !document.body.matches('.calm,.idle,.gaming')) frame = requestAnimationFrame(tick);
  }
  function tick() {
    if (!node.isConnected) return cleanup();
    ry += 0.5;
    apply();
    frame = requestAnimationFrame(tick);
  }
  observer.observe(document.body, { attributes: true, attributeFilter: ['class'], childList: true });
  observer.observe(stage, { childList: true });
  reduced.addEventListener('change', sync);
  apply(); sync();
}
