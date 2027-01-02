import { $, h, icon, toast } from '../ui.js';
import { cur } from '../state.js';

const LINES = [];            // { txt, lvl }
const MAX = 5000;
let level = 'all', query = '', follow = true, pending = false;
let lastLvl = 'info';

const classify = m => {
  if (/^\s+at\s|^Caused by|^\s*\.\.\. \d+ more/.test(m)) return lastLvl === 'err' ? 'err' : 'warn';
  if (/\b(ERROR|FATAL|SEVERE)\b|Exception|Error:/.test(m)) return 'err';
  if (/\bWARN(ING)?\b/.test(m)) return 'warn';
  return 'info';
};

const visible = () => {
  const q = query.toLowerCase();
  return LINES.filter(l => (level === 'all' || (level === 'warn' ? l.lvl !== 'info' : l.lvl === 'err')) && (!q || l.txt.toLowerCase().includes(q)));
};

function paint() {
  pending = false;
  const box = $('#log'); if (document.body.matches('.idle') || !box || !$('#t-console').classList.contains('on')) return;
  const list = visible().slice(-1500);
  const frag = document.createDocumentFragment();
  // Group consecutive lines so long runs of output only need one text node.
  for (let i = 0; i < list.length;) {
    const level = list[i].lvl;
    const lines = [];
    while (list[i]?.lvl === level) lines.push(list[i++].txt);
    const run = document.createElement('span');
    run.className = level === 'err' ? 'l-err' : level === 'warn' ? 'l-warn' : '';
    run.textContent = lines.join('\n') + '\n';
    frag.append(run);
  }
  box.replaceChildren(frag);
  $('#logcount').textContent = `${list.length} / ${LINES.length} lines`;
  if (follow) box.scrollTop = box.scrollHeight;
}
export function onShow() { paint(); }
const schedule = () => {
  if (pending || !$('#t-console').classList.contains('on')) return;
  pending = true;
  setTimeout(() => requestAnimationFrame(paint), 150);
};
// Unfocused launcher: keep buffering lines but do not touch the DOM until it is focused again.
addEventListener('nexo-resume', () => { if (LINES.length) schedule(); });

export function mount(root) {
  const seg = h('div', { class: 'seg' }, [['all', 'All'], ['warn', 'Warnings'], ['err', 'Errors']].map(([k, l]) =>
    h('button', { 'data-k': k, class: k === level ? 'on' : '', onclick: e => {
      level = k; seg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === e.currentTarget)); paint();
    } }, l)));
  root.append(h('div', { class: 'console-wrap' },
    h('div', { class: 'logtools' }, seg,
      h('div', { class: 'searchbox' }, icon('search'), h('input', { class: 'input', id: 'logq', placeholder: 'Filter log...', oninput: e => { query = e.target.value; paint(); } })),
      h('button', { class: 'btn ghost sm', id: 'logfollow', title: 'Auto-scroll', onclick: e => { follow = !follow; e.currentTarget.classList.toggle('on', follow); if (follow) paint(); } }, icon('radio'), 'Follow'),
      h('button', { class: 'btn ghost sm', onclick: () => { LINES.length = 0; paint(); } }, icon('trash'), 'Clear'),
      h('button', { class: 'btn ghost sm', id: 'logcopy', onclick: () => navigator.clipboard.writeText($('#log').textContent).then(() => toast('Log copied', 'ok')).catch(() => toast('Copy failed', 'err')) }, icon('copy'), 'Copy log'),
      h('button', { class: 'btn ghost sm', onclick: () => cur() && nexo.openSub(cur().id, 'logs') }, icon('folder'), 'Open logs'),
      h('button', { class: 'btn ghost sm', title: 'Zip of logs, crash reports and mod list with secrets removed', onclick: async () => { try { const r = await nexo.exportLogs(cur().id, $('#log').textContent); if (r) toast('Support bundle saved', 'ok'); } catch (e) { toast(String(e.message || e), 'err'); } } }, icon('archive'), 'Support bundle'),
      h('button', { class: 'btn ghost sm', onclick: async () => { try { const r = await nexo.uploadLog(cur().id, $('#log').textContent); if (r) { await navigator.clipboard.writeText(r.url); toast('Link copied: ' + r.url, 'ok'); } } catch (e) { toast(String(e.message || e), 'err'); } } }, icon('link'), 'Upload log'),
      h('small', { class: 'muted', id: 'logcount' })),
    h('pre', { id: 'log' })));
  $('#logfollow').classList.add('on');

  nexo.onLog(m => {
    for (const t of String(m).split(/\r?\n/)) {
      if (!t) continue;
      const lvl = classify(t);
      if (!/^\s+at\s|^Caused by|^\s*\.\.\./.test(t)) lastLvl = lvl;
      LINES.push({ txt: t, lvl });
    }
    if (LINES.length > MAX) LINES.splice(0, LINES.length - MAX + 1000);
    if (!document.body.matches('.idle')) schedule();
  });
  paint();
}
