// Accessibility helpers that apply app-wide without touching every view.
const FOCUSABLE = 'button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

function label(root) {
  root.querySelectorAll?.('button:not([aria-label]),[role=button]:not([aria-label])').forEach(b => {
    if (b.textContent.trim()) return;
    const t = b.getAttribute('title');
    if (t) b.setAttribute('aria-label', t);
  });
  root.querySelectorAll?.('img:not([alt])').forEach(i => i.setAttribute('alt', ''));
}

function dialog(ov) {
  const m = ov.querySelector('.modal') || ov.firstElementChild;
  if (!m || ov._a11y) return;
  ov._a11y = true;
  const prev = document.activeElement;
  m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true');
  const t = m.querySelector('h3'); if (t) { t.id = t.id || 'dlg' + Math.random().toString(36).slice(2, 7); m.setAttribute('aria-labelledby', t.id); }
  setTimeout(() => { if (!m.contains(document.activeElement)) (m.querySelector('textarea,input,select') || m.querySelector('.row.end .btn:last-child') || m.querySelector(FOCUSABLE))?.focus(); }, 30);
  ov.addEventListener('keydown', e => {
    if (e.key !== 'Tab') return;
    const f = [...m.querySelectorAll(FOCUSABLE)].filter(x => x.offsetParent !== null);
    if (!f.length) return;
    const a = f[0], z = f[f.length - 1];
    if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
    else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
  });
  new MutationObserver((_, o) => { if (!document.body.contains(ov)) { o.disconnect(); if (prev && document.body.contains(prev)) prev.focus?.(); } }).observe(document.body, { childList: true });
}

function tabs() {
  const nav = document.getElementById('tabs'); if (!nav) return;
  nav.setAttribute('role', 'tablist'); nav.setAttribute('aria-orientation', 'vertical');
  const sync = () => nav.querySelectorAll('button').forEach(b => { b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(b.classList.contains('on'))); b.tabIndex = b.classList.contains('on') ? 0 : -1; if (!b.getAttribute('aria-label')) b.setAttribute('aria-label', b.textContent.trim() || b.dataset.t); });
  sync();
  new MutationObserver(sync).observe(nav, { subtree: true, attributes: true, attributeFilter: ['class'], childList: true });
  nav.addEventListener('keydown', e => {
    const k = e.key; if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(k)) return;
    const b = [...nav.querySelectorAll('button')], i = b.indexOf(document.activeElement); if (i < 0) return;
    e.preventDefault();
    const n = k === 'Home' ? 0 : k === 'End' ? b.length - 1 : (i + (k === 'ArrowDown' || k === 'ArrowRight' ? 1 : -1) + b.length) % b.length;
    b[n].focus(); b[n].click();
  });
}

export function initA11y() {
  label(document);
  new MutationObserver(ms => {
    for (const m of ms) for (const n of m.addedNodes) {
      if (n.nodeType !== 1) continue;
      label(n);
      if (n.matches?.('.overlay')) dialog(n);
    }
  }).observe(document.body, { childList: true, subtree: true });
  tabs();
}
