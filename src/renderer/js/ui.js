// Small DOM + formatting helpers shared by every view.
import { ICONS } from './icons.js';
import { tr } from './i18n.js';
export const $ = (s, r = document) => r.querySelector(s);

export function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e[k] = ev => { v(ev); };   // never return false: that would cancel the default action
    else e.setAttribute(k, v === true ? '' : (k === 'placeholder' || k === 'title') ? tr(v) : v);
  }
  const add = k => { if (Array.isArray(k)) k.forEach(add); else if (k != null && k !== false) e.append(typeof k === 'string' ? tr(k) : k); };
  kids.forEach(add);
  return e;
}

const ALIAS = { 'bar-chart': 'chart-column', 'arrow-up': 'circle-arrow-up', home: 'house', box: 'package', sliders: 'sliders-horizontal', trash: 'trash-2', folder: 'folder-open', refresh: 'refresh-cw', alert: 'triangle-alert' };
const FILLED = { play: '<polygon points="7 3 21 12 7 21 7 3"/>', stop: '<rect x="5" y="5" width="14" height="14" rx="2.5"/>' };
export function icon(name, size) {
  const s = h('span', { class: 'ico' });
  const key = ALIAS[name] || name;
  s.innerHTML = FILLED[key]   // static, trusted SVG strings only
    ? `<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round">${FILLED[key]}</svg>`
    : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[key] || ''}</svg>`;
  if (size) s.style.width = s.style.height = size + 'px';
  return s;
}

export function toast(msg, kind = '') {
  const t = h('div', { class: 'toast ' + kind }, tr(msg));
  $('#toasts').append(t);
  setTimeout(() => t.remove(), 4500);
}
const FRIENDLY = [
  [/ENOTFOUND|EAI_AGAIN|ECONNREFUSED|fetch failed|ETIMEDOUT|network/i, 'Cannot reach the internet. Check your connection (or VPN/firewall) and try again.'],
  [/ENOSPC/i, 'Your disk is full. Free some space and retry.'],
  [/EACCES|EPERM/i, 'Permission denied. Close anything using the file (Minecraft, antivirus) and retry.'],
  [/EBUSY/i, 'A file is in use by another program. Close Minecraft and retry.'],
  [/ENOENT/i, 'A file or folder is missing. It may have been moved or deleted.'],
  [/\b429\b|rate limit/i, 'Too many requests. Wait a minute and try again.'],
  [/\b(403|404)\b/i, 'The server refused or could not find that file. It may have been removed.'],
  [/Java extract failed|Java binary not found/i, 'Java could not be unpacked. Remove it in Launcher > Java & versions and retry.'],
  [/sha\d* ?(mismatch|check)|checksum|hash/i, 'The download was corrupted. Try again.'],
  [/OutOfMemory|heap/i, 'Not enough RAM. Raise it in the profile settings.']
];
export const errMsg = e => {
  const raw = String(e?.message || (typeof e === 'object' ? (e?.error || e?.name || JSON.stringify(e)) : e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  const f = FRIENDLY.find(([re]) => re.test(raw));
  return f ? `${f[1]}${raw.length < 140 ? ` (${raw})` : ''}` : raw;
};

export function toggle(label, checked, onchange, hint) {
  return h('label', { class: 'switch' },
    h('input', { type: 'checkbox', checked, onchange: e => onchange(e.target.checked) }),
    h('span', { class: 'track' }),
    h('span', {}, label, hint ? h('small', {}, hint) : null));
}

export const dur = ms => {
  const m = Math.floor(ms / 60000);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
};
export const fmt = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(0) + 'k' : String(n);

export const size = n => n >= 2 ** 30 ? (n / 2 ** 30).toFixed(1) + ' GB' : n >= 2 ** 20 ? (n / 2 ** 20).toFixed(0) + ' MB' : (n / 1024).toFixed(0) + ' KB';

// Modal confirm. Resolves null on cancel, or { checked } on confirm.
export function confirmBox(title, text, { okLabel = 'Confirm', danger = true, checkbox } = {}) {
  return new Promise(res => {
    let cb = null;
    const close = v => { ov.remove(); res(v); };
    const opt = checkbox
      ? h('label', { class: 'switch' }, (cb = h('input', { type: 'checkbox' })), h('span', { class: 'track' }), h('span', {}, checkbox))
      : null;
    const ov = h('div', { class: 'overlay', onclick: e => e.target === ov && close(null) },
      h('div', { class: 'modal' }, h('h3', {}, title), h('p', { class: 'muted' }, text), opt,
        h('div', { class: 'row end' },
          h('button', { class: 'btn ghost', onclick: () => close(null) }, 'Cancel'),
          h('button', { class: 'btn' + (danger ? ' danger' : ''), onclick: () => close({ checked: cb ? cb.checked : false }) }, okLabel))));
    document.body.append(ov);
  });
}

export function showModal(title, nodes, actions = [], cls = '') {
  const close = () => ov.remove();
  const ov = h('div', { class: 'overlay', onclick: e => e.target === ov && close() },
    h('div', { class: 'modal ' + cls }, h('h3', {}, title), ...nodes,
      h('div', { class: 'row end' },
        ...actions.map(a => h('button', { class: 'btn ghost', onclick: a.run }, a.label)),
        h('button', { class: 'btn', onclick: close }, 'Close'))));
  document.body.append(ov);
  return close;
}

// Tiny inline line chart. values: numbers (null = gap). Returns an <svg>.
export function spark(values, w = 90, ht = 24) {
  const v = values.filter(x => x != null);
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${w} ${ht}`); svg.setAttribute('width', w); svg.setAttribute('height', ht); svg.setAttribute('class', 'spark');
  if (v.length < 2) return svg;
  const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
  const pts = values.map((x, i) => x == null ? null : `${(i / (values.length - 1) * (w - 4) + 2).toFixed(1)},${(ht - 3 - (x - lo) / span * (ht - 6)).toFixed(1)}`).filter(Boolean);
  const pl = document.createElementNS(NS, 'polyline');
  pl.setAttribute('points', pts.join(' ')); pl.setAttribute('fill', 'none'); pl.setAttribute('stroke', 'currentColor'); pl.setAttribute('stroke-width', '1.6');
  pl.setAttribute('stroke-linejoin', 'round'); pl.setAttribute('stroke-linecap', 'round');
  svg.append(pl);
  return svg;
}

// Summary of an add/import: replaced, duplicates, warnings. Shows a modal only when there is something to read.
export function showReport(title, r) {
  const rows = [];
  const sec = (label, list, cls) => Array.isArray(list) && list.length && rows.push(h('div', { class: 'rep ' + cls }, h('b', {}, `${label} (${list.length})`), h('ul', {}, ...list.slice(0, 12).map(x => h('li', {}, typeof x === 'string' ? x : x.text)))));
  sec('Replaced with newer', r.replaced, 'ok');
  sec('Skipped', [...(r.skipped && !Array.isArray(r.skipped) ? [] : r.skipped || []), ...(r.notes || [])], 'dim');
  sec('Warnings', r.warnings, 'warn');
  if (rows.length) showModal(title, rows);
  return rows.length;
}

// window.prompt() is not available in Electron: small modal text input. Resolves null on cancel.
export function askText(title, text, value = '', okLabel = 'OK') {
  return new Promise(res => {
    const input = h('input', { class: 'input', value, onkeydown: e => { if (e.key === 'Enter') close(input.value); else if (e.key === 'Escape') close(null); } });
    const close = v => { ov.remove(); res(v); };
    const ov = h('div', { class: 'overlay', onclick: e => e.target === ov && close(null) },
      h('div', { class: 'modal' }, h('h3', {}, title), text ? h('p', { class: 'muted' }, text) : null, input,
        h('div', { class: 'row end' }, h('button', { class: 'btn ghost', onclick: () => close(null) }, 'Cancel'), h('button', { class: 'btn', onclick: () => close(input.value) }, okLabel))));
    document.body.append(ov); input.focus(); input.select();
  });
}
