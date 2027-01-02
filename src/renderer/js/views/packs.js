import { $, h, icon, toast, errMsg, fmt } from '../ui.js';
import { S, hooks } from '../state.js';

let busy = false;

export function mount(root) {
  root.append(
    h('div', { class: 'row' },
      h('div', { class: 'searchbox' }, icon('search'),
        h('input', { class: 'input', id: 'pq', placeholder: 'Search modpacks on Modrinth...', onkeydown: e => e.key === 'Enter' && search() })),
      h('button', { class: 'btn', onclick: search }, 'Search'),
      h('button', { class: 'btn ghost', onclick: fromFile }, icon('upload'), 'From file...')),
    h('p', { class: 'muted', id: 'pstatus' }, 'Installing a modpack creates a new profile with everything set up. Fabric, Quilt and Forge packs are supported (NeoForge is not).'),
    h('div', { class: 'list', id: 'pres' }));
  nexo.onProgress(({ label, pct }) => { if (busy) $('#pstatus').textContent = label + (pct >= 0 ? ` - ${Math.round(pct * 100)}%` : '...'); });
}

export function onShow() { if (!$('#pres').children.length) search(); }

let moreAt = 0;
async function search(more = false) {
  const box = $('#pres');
  if (more !== true) { moreAt = 0; box.replaceChildren(h('div', { class: 'empty' }, 'Searching...')); }
  else box.querySelector('.more')?.remove();
  try {
    const hits = await nexo.searchPacks($('#pq').value.trim(), moreAt);
    if (more !== true) box.replaceChildren();
    moreAt += hits.length;
    if (!hits.length && !moreAt) box.append(h('div', { class: 'empty' }, 'No modpacks found'));
    for (const m of hits) {
      const forge = m.loaders.length && !m.loaders.some(l => ['fabric', 'quilt', 'forge'].includes(l));
      const btn = h('button', { class: 'btn sm', disabled: forge || null, onclick: () => install(m, btn) }, forge ? 'NeoForge only' : 'Install');
      box.append(h('div', { class: 'item' }, m.icon ? h('img', { loading: 'lazy', decoding: 'async', src: m.icon, alt: '' }) : h('div', { class: 'ph' }),
        h('div', { class: 't' }, h('b', {}, m.title),
          h('small', {}, `${m.author} - ${fmt(m.downloads)} downloads${m.loaders.length ? ' - ' + m.loaders.join(', ') : ''}`), h('small', {}, m.description)), btn));
    }
    if (hits.length >= 20) box.append(h('button', { class: 'btn ghost more', onclick: () => search(true) }, 'Load more'));
  } catch (e) { box.replaceChildren(h('div', { class: 'empty' }, errMsg(e))); }
}

async function install(m, btn) {
  if (busy) return toast('Another install is running', 'err');
  busy = true; btn.disabled = true; btn.textContent = 'Installing...';
  try {
    const p = await nexo.installPack(m.id);
    S.profiles = await nexo.getProfiles(); S.cur = p.id; hooks.all();
    btn.textContent = 'Installed'; toast(`${p.name} installed - press Play!`, 'ok');
  } catch (e) { btn.disabled = false; btn.textContent = 'Install'; toast(errMsg(e), 'err'); }
  busy = false;
}

async function fromFile() {
  if (busy) return toast('Another install is running', 'err');
  busy = true;
  try {
    const p = await nexo.installPackFile();
    if (p) { S.profiles = await nexo.getProfiles(); S.cur = p.id; hooks.all(); toast(`${p.name} installed - press Play!`, 'ok'); }
  } catch (e) { toast(errMsg(e), 'err'); }
  busy = false;
}
