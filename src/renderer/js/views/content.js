import { $, h, icon, toast, errMsg, fmt, showReport, showModal } from '../ui.js';
import { S, cur } from '../state.js';
import { packOrder } from './worldtools.js';
import { openGraph, openSuggestions, openWhy, previewUpdates } from './modtools.js';

let upd = {};   // file -> update info for the current profile (mods)
let updFor = '';

const TYPES = [['mod', 'Mods'], ['resourcepack', 'Resource packs'], ['shader', 'Shaders']];

export function mount(root) {
  root.append(
    h('div', { class: 'row' },
      h('div', { class: 'seg', id: 'ctype' }, TYPES.map(([k, l]) =>
        h('button', { 'data-k': k, class: k === S.ctype ? 'on' : '', onclick: () => setType(k) }, l))),
      h('div', { class: 'searchbox' }, icon('search'),
        h('input', { class: 'input', id: 'msq', placeholder: 'Search Modrinth...', onkeydown: e => e.key === 'Enter' && search() })),
      h('button', { class: 'btn', onclick: () => search() }, 'Search')),
    h('div', { class: 'drop', onclick: pickFiles }, icon('upload'),
      h('div', {}, h('b', {}, 'Add your own files'), h('small', {}, 'Drop .jar mods, .zip packs or pack folders anywhere on this tab, or click to browse'))),
    h('div', { id: 'cpanel' }),
    h('div', { class: 'list', id: 'mres' }),
    h('div', { class: 'card-head' }, h('h3', {}, icon('layers'), 'Installed'),
      h('div', { class: 'row wrap' },
        h('button', { class: 'btn ghost sm', id: 'graph', onclick: () => openGraph() }, icon('network'), 'Dependencies'),
        h('button', { class: 'btn ghost sm', id: 'suggest', onclick: openSuggestions }, icon('sparkles'), 'Suggestions'),
        h('button', { class: 'btn ghost sm', id: 'order', hidden: true, onclick: () => packOrder(renderInstalled) }, 'Pack order'),
        h('button', { class: 'btn ghost sm', id: 'iris', hidden: true, onclick: installIris }, 'Install Iris (shader support)'),
        h('button', { class: 'btn ghost sm', id: 'chk', onclick: checkUpdates }, icon('circle-arrow-up'), 'Check updates'),
        h('button', { class: 'btn ghost sm', onclick: updateAll }, icon('refresh'), 'Update all'),
        h('button', { class: 'btn ghost sm', title: 'Remove identical files and older versions of the same mod/pack', onclick: cleanDupes }, icon('trash-2'), 'Clean duplicates'),
        h('button', { class: 'btn ghost sm', id: 'audit', onclick: auditNow }, icon('shield'), 'Check problems'))),
    h('div', { id: 'updbar' }),
    h('div', { class: 'list', id: 'minst' }));
  wireDrop(root);
}

function setType(k) {
  S.ctype = k;
  document.querySelectorAll('#ctype button').forEach(b => b.classList.toggle('on', b.dataset.k === k));
  $('#mres').replaceChildren();
  renderInstalled(); search();
}

let shownFor = '', listSeq = 0, searchSeq = 0;
const key = () => { const p = cur(); return `${p.id}|${p.mc}|${p.loader}|${S.ctype}`; };
export function onShow() { renderInstalled(); if (shownFor !== key()) search(); }

export async function renderInstalled() {
  if (!$('#t-content')?.classList.contains('on')) return;
  renderPanel();
  const p = cur(); const box = $('#minst'); if (!p) return;
  const type = S.ctype;
  $('#iris').hidden = type !== 'shader';
  $('#order').hidden = type !== 'resourcepack';
  for (const id of ['#chk', '#graph', '#suggest']) $(id).hidden = type !== 'mod';
  if (updFor !== p.id) { upd = {}; updFor = p.id; }
  renderUpdBar();
  const seq = ++listSeq;
  const [items, meta] = await Promise.all([nexo.listContent(p.id, type), type === 'mod' ? nexo.getModMeta(p.id) : {}]);
  if (seq !== listSeq) return;   // a newer render (other tab or profile) is on its way
  const pinned = m => !!meta[m.file.replace(/\.disabled$/, '')]?.pin;
  box.replaceChildren();
  if (!items.length) box.append(h('div', { class: 'empty' }, 'Nothing installed yet'));
  for (const m of items)
    box.append(h('div', { class: 'item' + (m.enabled ? '' : ' off') }, m.icon ? h('img', { loading: 'lazy', decoding: 'async', src: m.icon, alt: '' }) : h('div', { class: 'ph' }, icon(type === 'mod' ? 'puzzle' : 'image', 18)),
      h('div', { class: 't' }, h('b', {}, m.file.replace(/\.disabled$/, '')), h('small', {}, `${m.dir ? 'folder' : (m.size / 1024).toFixed(0) + ' KB'}${m.enabled ? '' : ' - disabled'}${upd[m.file] ? (upd[m.file].outdated ? ' - outdated' : ' - up to date') : ''}`)),
      upd[m.file]?.outdated && upd[m.file].changelog ? h('button', { class: 'btn ghost sm', title: 'What changed', onclick: () => showModal(`${upd[m.file].title}: ${upd[m.file].current} -> ${upd[m.file].latest}`, [h('pre', { class: 'rep', style: 'white-space:pre-wrap' }, upd[m.file].changelog)]) }, icon('file-text')) : null,
      upd[m.file]?.outdated ? h('button', { class: 'btn sm', title: `${upd[m.file].current} -> ${upd[m.file].latest}`, onclick: e => updateOne(m.file, e.currentTarget) }, icon('circle-arrow-up'), `Update ${upd[m.file].latest}`) : null,
      type === 'mod' ? h('button', { class: 'icon-btn' + (pinned(m) ? ' on' : ''), title: pinned(m) ? 'Pinned: skipped by Update all (click to unpin)' : 'Pin: keep this version', onclick: async () => { await nexo.setModMeta(p.id, m.file, { pin: !pinned(m) }); renderInstalled(); } }, icon('star')) : null,
      type === 'mod' ? h('button', { class: 'icon-btn', title: 'Why is this installed?', onclick: () => openWhy(m.file) }, icon('info')) : null,
      type === 'mod' ? h('button', { class: 'btn ghost sm', onclick: async () => { await nexo.toggleMod(p.id, m.file); renderInstalled(); } }, m.enabled ? 'Disable' : 'Enable') : null,
      h('button', { class: 'icon-btn', title: 'Remove', onclick: async () => { await nexo.removeContent(p.id, type, m.file); renderInstalled(); search(); } }, icon('trash'))));
}

function markDone(btn) { btn.textContent = 'Installed'; btn.disabled = true; btn.classList.add('ghost'); }

let moreAt = 0;
async function search(more = false) {
  const p = cur(); const box = $('#mres');
  const seq = ++searchSeq; shownFor = key();
  if (more !== true) { moreAt = 0; box.replaceChildren(...[1, 2, 3].map(() => h('div', { class: 'skel' }))); }
  else box.querySelector('.more')?.remove();
  try {
    const hits = await nexo.searchContent($('#msq').value.trim(), S.ctype, p.id, moreAt);
    if (seq !== searchSeq) return;
    if (more !== true) box.replaceChildren();
    moreAt += hits.length;
    if (!hits.length && !moreAt) box.append(h('div', { class: 'empty' }, `Nothing found for ${p.mc}`));
    for (const m of hits) {
      const btn = h('button', { class: 'btn sm', onclick: async () => {
        btn.disabled = true; btn.textContent = 'Installing...';
        try { await nexo.installContent(p.id, m.id, S.ctype); markDone(btn); renderInstalled(); }
        catch (e) { btn.disabled = false; btn.textContent = 'Install'; toast(errMsg(e), 'err'); }
      } }, 'Install');
      if (m.installed) markDone(btn);
      box.append(h('div', { class: 'item' }, m.icon ? h('img', { loading: 'lazy', decoding: 'async', src: m.icon, alt: '' }) : h('div', { class: 'ph' }),
        h('div', { class: 't' }, h('b', {}, m.title), h('small', {}, `${m.author} - ${fmt(m.downloads)} downloads`), h('small', {}, m.description)), btn));
    }
    if (hits.length >= 20) box.append(h('button', { class: 'btn ghost more', onclick: () => search(true) }, 'Load more'));
  } catch (e) { if (seq === searchSeq) { shownFor = ''; box.replaceChildren(h('div', { class: 'empty' }, errMsg(e))); } }
}

async function installIris() {
  toast('Installing Iris...');
  try { await nexo.installContent(cur().id, 'iris', 'mod'); toast('Iris installed', 'ok'); }
  catch (e) { toast(errMsg(e), 'err'); }
}

async function cleanDupes() {
  try {
    const r = await nexo.cleanDuplicates(cur().id, S.ctype);
    toast(r.length ? `Removed ${r.length} duplicate${r.length === 1 ? '' : 's'}` : 'No duplicates found', 'ok');
    if (r.length) showModal('Removed duplicates', [h('ul', {}, r.map(x => h('li', {}, x)))]);
    renderInstalled();
  } catch (e) { toast(errMsg(e), 'err'); }
}
async function auditNow() {
  try {
    const w = await nexo.auditMods(cur().id);
    if (!w.length) return toast('No problems found', 'ok');
    const fix = async () => {
      toast('Installing missing dependencies...');
      try { const r = await nexo.fixMissing(cur().id); toast(`Installed ${r.installed.length}${r.failed.length ? `, ${r.failed.length} failed` : ''}`, r.failed.length ? 'warn' : 'ok'); renderInstalled(); }
      catch (e) { toast(errMsg(e), 'err'); }
    };
    showModal('Problems found', [h('ul', {}, w.map(x => h('li', {}, x.text)))], w.some(x => x.type === 'missing') ? [{ label: 'Install missing', run: fix }] : []);
  } catch (e) { toast(errMsg(e), 'err'); }
}
async function updateAll() {
  toast('Updating content...');
  try { await nexo.updateAll(cur().id); toast('Everything is up to date', 'ok'); renderInstalled(); }
  catch (e) { toast(errMsg(e), 'err'); }
}

function report(r) {
  if (!r) return;
  const rep = Array.isArray(r.replaced) ? r.replaced : [], warn = Array.isArray(r.warnings) ? r.warnings : [];
  const msg = `Added ${r.added.length} file${r.added.length === 1 ? '' : 's'}` + (rep.length ? `, replaced ${rep.length}` : '') + (r.skipped.length ? `, skipped ${r.skipped.length}` : '') + (warn.length ? `, ${warn.length} warning${warn.length === 1 ? '' : 's'}` : '');
  toast(msg, warn.length ? 'warn' : r.added.length ? 'ok' : 'err');
  showReport('Add summary', r);
  renderInstalled();
}
async function pickFiles() {
  try { report(await nexo.pickAdd(cur().id, S.ctype)); } catch (e) { toast(errMsg(e), 'err'); }
}
function wireDrop(root) {
  root.ondragover = e => { e.preventDefault(); root.classList.add('drag'); };
  root.ondragleave = e => { if (e.target === root) root.classList.remove('drag'); };
  root.ondrop = async e => {
    e.preventDefault(); root.classList.remove('drag');
    const paths = [...e.dataTransfer.files].map(f => nexo.pathFor(f)).filter(Boolean);
    if (!paths.length) return;
    try { report(await nexo.addFiles(cur().id, S.ctype, paths)); } catch (err) { toast(errMsg(err), 'err'); }
  };
}

async function checkUpdates(e) {
  const p = cur(), btn = e.currentTarget;
  btn.disabled = true; toast('Checking Modrinth...');
  try {
    const r = await nexo.checkUpdates(p.id);
    upd = Object.fromEntries(r.items.map(i => [i.file, i])); updFor = p.id; upd.__unknown = r.unknown.length;
    const n = r.items.filter(i => i.outdated).length;
    toast(n ? `${n} mod${n === 1 ? '' : 's'} can be updated` : 'All mods are up to date', n ? '' : 'ok');
    renderInstalled();
  } catch (err) { toast(errMsg(err), 'err'); }
  btn.disabled = false;
}

function renderUpdBar() {
  const box = $('#updbar'); if (!box) return;
  box.replaceChildren();
  const items = Object.values(upd).filter(x => typeof x === 'object');
  if (S.ctype !== 'mod' || !items.length) return;
  const out = items.filter(i => i.outdated);
  box.append(h('div', { class: 'row wrap' },
    h('span', { class: 'chip ' + (out.length ? 'warn' : 'ok') }, icon(out.length ? 'circle-arrow-up' : 'badge-check'), out.length ? `${out.length} outdated` : 'Everything up to date'),
    h('small', { class: 'muted' }, `${items.length} checked` + (upd.__unknown ? ` - ${upd.__unknown} not on Modrinth (can't be checked)` : '')),
    h('button', { class: 'btn ghost sm', title: 'Mod snapshots are saved automatically before updates', onclick: openSnapshots }, icon('history'), 'Restore mods'),
    out.length ? h('button', { class: 'btn sm', onclick: async e => {
      const b = e.currentTarget;
      if (!await previewUpdates(out)) return;
      b.disabled = true;
      try { const n = await nexo.updateOutdated(cur().id); toast(`Updated ${n} mod${n === 1 ? '' : 's'}`, 'ok'); upd = {}; renderInstalled(); }
      catch (err) { toast(errMsg(err), 'err'); b.disabled = false; }
    } }, icon('cloud-download'), `Update ${out.length}`) : null));
}

async function openSnapshots() {
  const p = cur();
  let list = []; try { list = await nexo.listModSnapshots(p.id); } catch (e) { return toast(errMsg(e), 'err'); }
  if (!list.length) return toast('No snapshots yet - one is saved automatically before every mod update');
  showModal('Restore mods', [h('small', { class: 'muted' }, 'Replaces your mods folder with the saved copy. Your current mods are snapshotted first.'), ...list.map(s => h('div', { class: 'item' },
    h('div', { class: 't' }, h('b', {}, new Date(s.mtime).toLocaleString()), h('small', {}, `${(s.size / 1048576).toFixed(1)} MB`)),
    h('button', { class: 'btn sm', onclick: async e => { e.currentTarget.disabled = true; try { const n = await nexo.restoreModSnapshot(p.id, s.file); toast(`Restored ${n} files`, 'ok'); renderInstalled(); } catch (err) { toast(errMsg(err), 'err'); e.currentTarget.disabled = false; } } }, 'Restore')))]);
}

async function updateOne(file, btn) {
  btn.disabled = true; btn.textContent = 'Updating...';
  try { await nexo.updateMod(cur().id, file); delete upd[file]; toast('Updated', 'ok'); renderInstalled(); }
  catch (e) { btn.disabled = false; toast(errMsg(e), 'err'); }
}

// Collections (mods) and shader switcher (shaders) live in one panel above the search results.
export async function renderPanel() {
  const host = $('#cpanel'); const p = cur(); if (!host || !p) return;
  const box = document.createDocumentFragment();
  const want = key(), done = () => { if (want === key()) host.replaceChildren(box); };
  if (S.ctype === 'mod') {
    if (!['fabric', 'quilt'].includes(p.loader)) return done();
    let cols = []; try { cols = await nexo.collections(); } catch { return done(); }
    box.append(h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h3', {}, icon('boxes'), 'Collections'), h('small', { class: 'muted' }, 'Install a whole set in one click')),
      h('div', { class: 'cards' }, cols.map(c => {
        const b = h('button', { class: 'btn sm', onclick: async () => {
          b.disabled = true; b.textContent = 'Installing...';
          try { const r = await nexo.installCollection(p.id, c.id); toast(`${c.name}: ${r.installed.length} installed${r.skipped.length ? `, ${r.skipped.length} skipped (no build for ${p.mc})` : ''}`, 'ok'); renderInstalled(); }
          catch (e) { toast(errMsg(e), 'err'); }
          b.disabled = false; b.textContent = 'Install all';
        } }, 'Install all');
        return h('div', { class: 'cardx' }, h('b', {}, icon(c.icon), c.name), h('small', {}, c.desc), h('div', { class: 'row' }, h('small', { class: 'muted grow' }, `${c.count} mods`), b));
      }))));
  } else if (S.ctype === 'shader') {
    const hist = (S.stats[p.id]?.history || []).filter(x => x.fps);
    const base = hist.length ? hist[hist.length - 1].fps : null;
    const r = await nexo.shaders(p.id, base);
    const use = async f => { try { await nexo.setShader(p.id, f); toast(f ? 'Shader set - it loads next launch' : 'Shaders turned off', 'ok'); renderPanel(); } catch (e) { toast(errMsg(e), 'err'); } };
    box.append(h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h3', {}, icon('sparkles'), 'Shader switcher'),
      h('small', { class: 'muted' }, base ? `FPS estimates use your logged ${base} FPS` : 'Log your FPS on the Play tab for FPS estimates')),
      h('div', { class: 'cards' },
        h('div', { class: 'cardx' + (!r.active ? ' on' : '') }, h('b', {}, 'Off'), h('small', {}, 'No shaders - maximum FPS'), h('button', { class: 'btn sm ghost', onclick: () => use(null) }, 'Use')),
        r.list.map(x => h('div', { class: 'cardx' + (r.active === x.file ? ' on' : '') },
          h('b', {}, x.name), h('div', { class: 'row tight' }, h('span', { class: 'chip ' + (x.tier === 'Light' ? 'ok' : x.tier === 'Heavy' ? 'bad' : 'warn') }, x.tier),
            h('small', {}, x.estFps ? `~${x.estFps} FPS (estimate)` : `~-${Math.round(x.impact * 100)}% FPS (estimate)`)),
          h('button', { class: 'btn sm' + (r.active === x.file ? '' : ' ghost'), onclick: () => use(x.file) }, r.active === x.file ? 'Active' : 'Use')))),
      r.list.length ? null : h('div', { class: 'empty' }, 'No shader packs installed - search below or add .zip files. Needs Iris + Sodium.')));
  }
  done();
}
