// Mod dependency graph, "why is this installed?", suggestions and changelog preview.
import { h, icon, toast, errMsg, showModal } from '../ui.js';
import { cur } from '../state.js';

const NS = 'http://www.w3.org/2000/svg';
const sv = (t, a = {}, ...k) => { const e = document.createElementNS(NS, t); for (const [x, v] of Object.entries(a)) e.setAttribute(x, v); k.forEach(c => e.append(c)); return e; };
const tidy = t => String(t || '').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^#+\s*/gm, '').replace(/<[^>]+>/g, '').trim();

// ---------- changelog preview ----------
// items: [{ file, title, current, latest, changelog, date, channel }] -> resolves true when the player confirms.
export function previewUpdates(items) {
  return new Promise(res => {
    let done = false;
    const finish = v => { if (!done) { done = true; res(v); } };
    const rows = items.map(i => h('details', { class: 'chg', open: items.length === 1 || null },
      h('summary', {}, h('b', {}, i.title || i.file), h('span', { class: 'pill' }, `${i.current} → ${i.latest}`), i.channel && i.channel !== 'release' ? h('span', { class: 'chip warn' }, i.channel) : null,
        i.date ? h('small', { class: 'muted' }, new Date(i.date).toLocaleDateString()) : null),
      h('pre', { class: 'rep' }, tidy(i.changelog) || 'The author did not write a changelog for this version.')));
    const close = showModal(`Update ${items.length} mod${items.length === 1 ? '' : 's'}?`, [
      h('small', { class: 'muted' }, 'Read what changes first. Pre-release channels can be less stable.'), h('div', { class: 'chglist' }, rows)],
      [{ label: items.length === 1 ? 'Update' : `Update ${items.length}`, run: () => { close(); finish(true); } }], 'wide');
    // closing the dialog any other way counts as "no"
    const ov = document.querySelector('.overlay:last-of-type');
    new MutationObserver((_, o) => { if (!document.body.contains(ov)) { o.disconnect(); finish(false); } }).observe(document.body, { childList: true });
  });
}

// ---------- dependency graph ----------
export async function openGraph(focusId) {
  const p = cur();
  let g; try { g = await nexo.modGraph(p.id); } catch (e) { return toast(errMsg(e), 'err'); }
  if (!g.nodes.length) return toast('No mods installed', 'err');
  const byId = new Map(g.nodes.map(n => [n.id, n]));
  const out = new Map(), inn = new Map();   // out: mod -> what it needs; inn: mod -> what needs it
  for (const e of g.edges) { (out.get(e.from) || out.set(e.from, []).get(e.from)).push(e.to); (inn.get(e.to) || inn.set(e.to, []).get(e.to)).push(e.from); }
  const linked = g.nodes.filter(n => out.has(n.id) || inn.has(n.id));
  const lone = g.nodes.filter(n => !out.has(n.id) && !inn.has(n.id));

  // columns by longest path from the mods nothing needs
  const level = new Map(linked.map(n => [n.id, 0]));
  for (let pass = 0; pass < linked.length; pass++) {
    let changed = false;
    for (const e of g.edges) { const l = level.get(e.from) + 1; if (level.get(e.to) < l && l <= linked.length) { level.set(e.to, l); changed = true; } }
    if (!changed) break;
  }
  const cols = [];
  for (const n of linked) (cols[level.get(n.id)] ||= []).push(n);
  cols.forEach(c => c && c.sort((a, b) => b.dependents - a.dependents || a.name.localeCompare(b.name)));
  const NW = 170, NH = 26, GX = 90, GY = 10;
  const pos = new Map();
  cols.forEach((c, x) => c && c.forEach((n, y) => pos.set(n.id, { x: 12 + x * (NW + GX), y: 12 + y * (NH + GY) })));
  const W = 24 + cols.length * (NW + GX), H = 24 + Math.max(1, ...cols.map(c => (c || []).length)) * (NH + GY);

  const svg = sv('svg', { class: 'depgraph', width: W, height: H, viewBox: `0 0 ${W} ${H}` });
  const edgeEls = g.edges.map(e => {
    const a = pos.get(e.from), b = pos.get(e.to), x1 = a.x + NW, y1 = a.y + NH / 2, x2 = b.x, y2 = b.y + NH / 2, mx = (x1 + x2) / 2;
    const el = sv('path', { d: `M${x1},${y1}C${mx},${y1} ${mx},${y2} ${x2},${y2}`, class: 'dedge' }); svg.append(el); return { e, el };
  });
  const nodeEls = new Map();
  for (const n of linked) {
    const q = pos.get(n.id);
    const t = sv('text', { x: q.x + 8, y: q.y + 17, class: 'dtext' }); t.textContent = n.name.length > 24 ? n.name.slice(0, 23) + '…' : n.name;
    const tt = sv('title'); tt.textContent = `${n.name}${n.version ? ' ' + n.version : ''}\n${n.file}${n.enabled ? '' : '\n(disabled)'}\nneeded by ${n.dependents} mod(s)`;
    const gEl = sv('g', { class: 'dnode' + (n.enabled ? '' : ' off') }, sv('rect', { x: q.x, y: q.y, width: NW, height: NH, rx: 8 }), t, tt);
    gEl.style.cursor = 'pointer'; gEl.onclick = () => select(n.id);
    svg.append(gEl); nodeEls.set(n.id, gEl);
  }

  const info = h('div', { class: 'depinfo' });
  const closure = (id, map) => { const seen = new Set([id]), q = [id]; while (q.length) for (const x of map.get(q.shift()) || []) if (!seen.has(x)) { seen.add(x); q.push(x); } return seen; };
  async function select(id) {
    const up = closure(id, inn), down = closure(id, out), keep = new Set([...up, ...down]);
    nodeEls.forEach((el, k) => { el.classList.toggle('dim', !keep.has(k)); el.classList.toggle('sel', k === id); });
    edgeEls.forEach(({ e, el }) => el.classList.toggle('hot', (up.has(e.from) && up.has(e.to)) || (down.has(e.from) && down.has(e.to))));
    try {
      const w = await nexo.whyInstalled(p.id, id);
      info.replaceChildren(...[h('b', {}, w.name), h('p', { class: 'muted' }, w.summary),
        w.chains.length ? h('small', { class: 'muted' }, 'Chain' + (w.chains.length > 1 ? 's' : '') + ': ' + w.chains.slice(0, 4).map(c => c.join(' → ')).join('  |  ')) : null].filter(Boolean));
    } catch (e) { info.replaceChildren(h('small', {}, errMsg(e))); }
  }
  const reset = () => { nodeEls.forEach(el => el.classList.remove('dim', 'sel')); edgeEls.forEach(({ el }) => el.classList.remove('hot')); info.replaceChildren(h('small', { class: 'muted' }, 'Click a mod to see what needs it and what it needs.')); };
  reset();
  if (focusId && byId.has(focusId) && pos.has(focusId)) setTimeout(() => select(focusId), 0);

  const body = [
    h('div', { class: 'row wrap' }, h('span', { class: 'chip' }, icon('puzzle'), `${g.nodes.length} mods`), h('span', { class: 'chip' }, icon('network'), `${g.edges.length} links`),
      g.missing.length ? h('span', { class: 'chip warn' }, icon('alert'), `${g.missing.length} missing`) : h('span', { class: 'chip ok' }, icon('check'), 'no missing dependencies'),
      h('div', { class: 'grow' }), h('button', { class: 'btn ghost sm', onclick: reset }, 'Clear selection')),
    info,
    linked.length ? h('div', { class: 'depwrap' }, svg) : h('div', { class: 'empty' }, 'No mod depends on another one here.'),
    h('small', { class: 'muted' }, 'Arrows point from a mod to the mod it needs. Left column: mods nothing else needs.')
  ];
  if (g.missing.length) body.push(h('div', { class: 'card' }, h('b', {}, 'Missing dependencies'), h('ul', {}, g.missing.slice(0, 20).map(m => h('li', {}, `${byId.get(m.mod)?.name || m.mod} needs ${m.needs}`)))));
  if (lone.length) body.push(h('details', {}, h('summary', {}, `${lone.length} standalone mods (no links)`), h('div', { class: 'row wrap', style: 'margin-top:8px' }, lone.map(n => h('span', { class: 'chip', onclick: () => select(n.id) }, n.name)))));
  showModal('Mod dependencies', body, [], 'wide');
}

// ---------- suggestions ----------
export async function openSuggestions() {
  const p = cur();
  const box = h('div', { class: 'sugs' }, h('div', { class: 'skel' }));
  showModal(`Suggested mods for ${p.loader} ${p.mc}`, [h('small', { class: 'muted' }, 'Only mods with a build for your exact version are shown.'), box], [], 'wide');
  let r; try { r = await nexo.suggestMods(p.id); } catch (e) { return box.replaceChildren(h('div', { class: 'empty' }, errMsg(e))); }
  if (!r.items.length) return box.replaceChildren(h('div', { class: 'empty' }, r.note || 'Nothing to suggest'));
  const install = async (it, btn) => {
    btn.disabled = true; btn.textContent = 'Installing...';
    try { await nexo.installContent(p.id, it.slug, 'mod'); btn.textContent = 'Installed'; btn.classList.add('ghost'); it.installed = true; }
    catch (e) { btn.disabled = false; btn.textContent = 'Install'; toast(errMsg(e), 'err'); }
  };
  const group = (cat, title, ic) => {
    const items = r.items.filter(x => x.category === cat); if (!items.length) return null;
    const btns = [];
    const all = h('button', { class: 'btn sm', onclick: async () => { for (const [it, b] of btns) if (!it.installed) await install(it, b); } }, 'Install all missing');
    return h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h3', {}, icon(ic), title), all),
      h('div', { class: 'list' }, items.map(it => {
        const b = h('button', { class: 'btn sm' + (it.installed ? ' ghost' : ''), disabled: it.installed || null, onclick: () => install(it, b) }, it.installed ? 'Installed' : 'Install');
        btns.push([it, b]);
        return h('div', { class: 'item' }, it.icon ? h('img', { src: it.icon, alt: '' }) : h('div', { class: 'ph' }), h('div', { class: 't' }, h('b', {}, it.title), h('small', {}, it.why)), b);
      })));
  };
  box.replaceChildren(...[group('fps', 'Performance', 'zap'), group('qol', 'Quality of life', 'sparkles')].filter(Boolean));
}

// ---------- why is this installed ----------
export async function openWhy(file) {
  const p = cur();
  try {
    const g = await nexo.modGraph(p.id);
    const n = g.nodes.find(x => x.file === file);
    if (!n) return toast('Could not read this mod’s metadata', 'err');
    const w = await nexo.whyInstalled(p.id, n.id);
    showModal(`Why is ${w.name} installed?`, [
      h('p', {}, w.summary),
      w.direct.length ? h('div', { class: 'card' }, h('b', {}, 'Needed by'), h('div', { class: 'row wrap', style: 'margin-top:6px' }, w.direct.map(d => h('span', { class: 'chip' }, d.name)))) : null,
      w.chains.length ? h('div', { class: 'card' }, h('b', {}, 'Dependency chains'), h('ul', {}, w.chains.slice(0, 6).map(c => h('li', {}, c.join(' → '))))) : null
    ].filter(Boolean), [{ label: 'Show in graph', run: () => { document.querySelector('.overlay:last-of-type')?.remove(); openGraph(n.id); } }]);
  } catch (e) { toast(errMsg(e), 'err'); }
}
