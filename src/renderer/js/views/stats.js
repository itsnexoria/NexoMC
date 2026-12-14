// Playtime & launch dashboard: KPIs and SVG charts built from stats.json (no libraries).
import { $, h, icon, dur } from '../ui.js';
import { S } from '../state.js';

const NS = 'http://www.w3.org/2000/svg';
const DAY = 864e5;
let range = 30, scope = 'all';

const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  kids.forEach(k => e.append(k));
  return e;
};
const tip = text => { const t = el('title'); t.textContent = text; return t; };
const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
const dayKey = t => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };

function sessions() {
  const out = [];
  for (const p of S.profiles) {
    if (scope !== 'all' && scope !== p.id) continue;
    for (const s of S.stats[p.id]?.history || []) out.push({ ...s, pid: p.id, name: p.name });
  }
  return out.sort((a, b) => a.t - b.t);
}

// Vertical bars. data: [{ label, value, tip }]. Shows ~5 x labels.
export function bars(data, { unit = v => String(v), height = 170 } = {}) {
  const W = 640, H = height, L = 38, B = 22, T = 8, R = 6;
  const max = Math.max(1, ...data.map(d => d.value));
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img' });
  for (let i = 0; i <= 3; i++) {
    const y = T + (H - T - B) * (1 - i / 3);
    svg.append(el('line', { x1: L, x2: W - R, y1: y, y2: y, class: 'grid' }));
    const tx = el('text', { x: L - 6, y: y + 3, class: 'ax', 'text-anchor': 'end' }); tx.textContent = unit(max * i / 3); svg.append(tx);
  }
  const bw = (W - L - R) / data.length;
  data.forEach((d, i) => {
    const bh = (H - T - B) * d.value / max;
    const r = el('rect', { x: L + i * bw + bw * .12, y: H - B - bh, width: Math.max(1, bw * .76), height: Math.max(d.value ? 2 : 0, bh), rx: 3, class: 'col' }, tip(d.tip));
    svg.append(r);
    if (i % Math.ceil(data.length / 6) === 0) { const tx = el('text', { x: L + i * bw + bw / 2, y: H - 6, class: 'ax', 'text-anchor': 'middle' }); tx.textContent = d.label; svg.append(tx); }
  });
  return svg;
}

// Line chart. points: [{ x: index, value, tip }] with `n` slots on the x axis.
export function line(vals, { unit = v => String(v), height = 150, label = () => '' } = {}) {
  const W = 640, H = height, L = 42, B = 20, T = 8, R = 10;
  const pts = vals.map((v, i) => ({ v, i })).filter(p => p.v != null);
  if (!pts.length) return h('div', { class: 'empty' }, 'No data yet');
  const max = Math.max(...pts.map(p => p.v)) * 1.1 || 1, min = 0;
  const X = i => L + (vals.length < 2 ? (W - L - R) / 2 : (W - L - R) * i / (vals.length - 1));
  const Y = v => T + (H - T - B) * (1 - (v - min) / (max - min));
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img' });
  for (let i = 0; i <= 3; i++) {
    const y = T + (H - T - B) * (1 - i / 3);
    svg.append(el('line', { x1: L, x2: W - R, y1: y, y2: y, class: 'grid' }));
    const tx = el('text', { x: L - 6, y: y + 3, class: 'ax', 'text-anchor': 'end' }); tx.textContent = unit(max * i / 3); svg.append(tx);
  }
  const path = pts.map((p, k) => `${k ? 'L' : 'M'}${X(p.i).toFixed(1)},${Y(p.v).toFixed(1)}`).join('');
  svg.append(el('path', { d: `${path}L${X(pts.at(-1).i)},${H - B}L${X(pts[0].i)},${H - B}Z`, class: 'area' }));
  svg.append(el('path', { d: path, class: 'ln' }));
  for (const p of pts) svg.append(el('circle', { cx: X(p.i), cy: Y(p.v), r: 3.5, class: 'dot' }, tip(label(p.i, p.v))));
  return svg;
}

function hbars(rows, unit) {
  const max = Math.max(1, ...rows.map(r => r.value));
  return h('div', { class: 'hbars' }, rows.map(r => h('div', { class: 'hb', title: `${r.name}: ${unit(r.value)}` },
    h('span', { class: 'hn' }, r.name), h('div', { class: 'hbt' }, h('i', { style: `width:${Math.max(2, r.value / max * 100)}%${r.color ? ';background:' + r.color : ''}` })), h('b', {}, unit(r.value)))));
}

const kpi = (label, value, sub) => h('div', { class: 'kpi' }, h('small', {}, label), h('b', {}, value), sub ? h('small', { class: 'muted' }, sub) : null);
const card = (title, ic, ...body) => h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h3', {}, icon(ic), title)), ...body);

export function mount(root) { root.append(h('div', { id: 'statbox', class: 'statbox' })); }
export function onShow() { nexo.getStats().then(s => { S.stats = s; render(); }).catch(render); }

export function render() {
  const box = $('#statbox'); if (!box) return;
  const all = sessions();
  const played = all.filter(s => s.playMs > 0);
  const total = played.reduce((a, s) => a + s.playMs, 0);
  const starts = all.filter(s => s.startMs).map(s => s.startMs);
  const crashes = all.filter(s => s.code && s.code !== 0).length;
  const fpsList = all.filter(s => s.fps).map(s => s.fps);

  const scopeSel = h('select', { class: 'input', onchange: e => { scope = e.target.value; render(); } },
    h('option', { value: 'all', selected: scope === 'all' }, 'All profiles'), ...S.profiles.map(p => h('option', { value: p.id, selected: scope === p.id }, p.name)));
  const rangeSeg = h('div', { class: 'seg' }, [7, 30, 90].map(d => h('button', { class: range === d ? 'on' : '', onclick: () => { range = d; render(); } }, `${d} days`)));

  box.replaceChildren(...[
    h('div', { class: 'row wrap' }, scopeSel, rangeSeg, h('div', { class: 'grow' }), h('small', { class: 'muted' }, `${all.length} sessions recorded`)),
    !all.length ? h('div', { class: 'empty' }, 'No sessions yet - play for a bit and your stats will show up here.') : null,
    all.length ? h('div', { class: 'kpis' },
      kpi('Total playtime', dur(total), `${(total / 36e5).toFixed(1)} hours`),
      kpi('Launches', String(all.length), `${S.profiles.length} profile${S.profiles.length === 1 ? '' : 's'}`),
      kpi('Avg session', dur(avg(played.map(s => s.playMs))), played.length ? `longest ${dur(Math.max(...played.map(s => s.playMs)))}` : ''),
      kpi('Avg startup', starts.length ? (avg(starts) / 1000).toFixed(1) + ' s' : '-', starts.length ? `best ${(Math.min(...starts) / 1000).toFixed(1)} s` : 'not measured yet'),
      kpi('Crash rate', all.length ? Math.round(crashes / all.length * 100) + '%' : '-', `${crashes} crashed exit${crashes === 1 ? '' : 's'}`),
      kpi('Avg FPS', fpsList.length ? String(Math.round(avg(fpsList))) : '-', fpsList.length ? `${fpsList.length} logged` : 'log it in Play')) : null,
    all.length ? daily() : null,
    all.length ? h('div', { class: 'grid2' }, byProfile(), weekdays(played)) : null,
    all.length ? h('div', { class: 'grid2' }, startup(all), fps(all)) : null].filter(Boolean));

  function daily() {
    const end = dayKey(Date.now()), by = {};
    for (const s of played) by[dayKey(s.t)] = (by[dayKey(s.t)] || 0) + s.playMs;
    const data = Array.from({ length: range }, (_, i) => {
      const d = end - (range - 1 - i) * DAY, v = by[d] || 0, dt = new Date(d);
      return { label: dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), value: v / 36e5, tip: `${dt.toLocaleDateString()}: ${dur(v)}` };
    });
    const inRange = data.reduce((a, d) => a + d.value, 0);
    return card(`Playtime per day`, 'chart-column', bars(data, { unit: v => v >= 1 ? v.toFixed(1) + 'h' : Math.round(v * 60) + 'm' }),
      h('small', { class: 'muted' }, `${inRange.toFixed(1)} h in the last ${range} days, ${data.filter(d => d.value > 0).length} active days`));
  }
  function byProfile() {
    const by = {};
    for (const s of played) (by[s.pid] = by[s.pid] || { name: s.name, value: 0, color: S.profiles.find(p => p.id === s.pid)?.color }).value += s.playMs;
    const rows = Object.values(by).sort((a, b) => b.value - a.value).slice(0, 8);
    return card('Playtime by profile', 'layers', rows.length ? hbars(rows, dur) : h('div', { class: 'empty' }, 'No playtime yet'));
  }
  function weekdays(list) {
    const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], v = Array(7).fill(0);
    for (const s of list) v[new Date(s.t).getDay()] += s.playMs;
    return card('When you play', 'calendar', bars(names.map((n, i) => ({ label: n, value: v[i] / 36e5, tip: `${n}: ${dur(v[i])}` })), { unit: x => x.toFixed(1) + 'h', height: 140 }));
  }
  function startup(list) {
    const recent = list.filter(s => s.startMs).slice(-40);
    return card('Launch time (seconds)', 'rocket', line(recent.map(s => s.startMs / 1000), { unit: v => v.toFixed(0) + 's', label: (i, v) => `${new Date(recent[i].t).toLocaleString()}: ${v.toFixed(1)} s (${recent[i].name})` }));
  }
  function fps(list) {
    const recent = list.filter(s => s.fps).slice(-40);
    return card('FPS you logged', 'activity', line(recent.map(s => s.fps), { unit: v => Math.round(v), label: (i, v) => `${new Date(recent[i].t).toLocaleString()}: ${v} FPS (${recent[i].name})` }));
  }
}
