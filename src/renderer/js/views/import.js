import { $, h, icon, toast, errMsg, toggle, showReport } from '../ui.js';
import { S, hooks, cur, persist, cancelPersist } from '../state.js';

const ITEMS = [
  ['options', 'Game settings (options.txt)'], ['servers', 'Server list (servers.dat)'],
  ['mods', 'Mods'], ['resourcepacks', 'Resource packs'], ['shaderpacks', 'Shader packs'],
  ['saves', 'Worlds'], ['screenshots', 'Screenshots']
];
let scanned = null, pick = {}, newProfile = true, skipBad = true;

export function mount(root) { render(); }
export function onShow() { render(); }

async function load(dir) {
  try { scanned = await nexo.scanImport(dir); pick = { options: true, servers: true, mods: true, resourcepacks: true, shaderpacks: true, saves: false, screenshots: false }; render(); }
  catch (e) { toast('Scan failed: ' + errMsg(e), 'err'); }
}

async function render() {
  const root = $('#t-import'); root.replaceChildren();
  const found = await nexo.detectImport();

  root.append(h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('h3', {}, icon('download'), 'Import from TLauncher / .minecraft'),
      h('button', { class: 'btn ghost sm', onclick: async () => { const d = await nexo.browseImport(); if (d) load(d); } }, icon('folder'), 'Browse...')),
    h('p', { class: 'muted' }, 'Bring your settings, mods, resource packs, shaders, worlds and servers across. Nothing is moved or deleted - files are copied.'),
    found.length
      ? h('div', { class: 'list' }, found.map(f => h('div', { class: 'item' }, h('div', { class: 't' }, h('b', {}, f.label), h('small', {}, f.dir)),
          h('button', { class: 'btn sm', onclick: () => load(f.dir) }, 'Scan'))))
      : h('div', { class: 'empty' }, 'No TLauncher or .minecraft folder found automatically - use Browse.')));

  if (!scanned) return;
  const sc = scanned;
  const mine = cur();
  const best = sc.profiles.find(p => p.mc) || {};

  root.append(h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('h3', {}, icon('search'), 'Found'), h('span', { class: 'pill' }, sc.root)),
    h('div', { class: 'stats' },
      ...[['Mods', sc.counts.mods], ['Resource packs', sc.counts.resourcepacks], ['Shaders', sc.counts.shaderpacks], ['Worlds', sc.counts.saves]]
        .map(([l, v]) => h('div', { class: 'stat' }, h('small', {}, l), h('b', {}, v)))),
    !(sc.counts.mods + sc.counts.resourcepacks + sc.counts.shaderpacks + sc.counts.saves) ? h('div', { class: 'note' }, 'Nothing found in this folder. Use Browse and pick the folder that contains "mods" or "saves" (your TLauncher game folder, usually .minecraft).') : null,
    sc.kinds.forge ? h('div', { class: 'note' }, `${sc.kinds.forge} Forge mods found. Forge mods only work in a Forge profile. When importing into a Fabric/Quilt profile they're skipped, because they would crash the game.`) : null,
    sc.accounts.length ? h('p', { class: 'muted' }, 'Usernames used before: ' + sc.accounts.join(', ') + ' - add them as offline accounts to keep your player data.') : null,
    sc.accounts.length ? h('div', { class: 'row wrap' }, sc.accounts.map(n => h('button', { class: 'btn ghost sm', onclick: async () => {
      try { S.acct = await nexo.addOffline(n); hooks.side(); toast(`Added ${n}`, 'ok'); } catch (e) { toast(errMsg(e), 'err'); }
    } }, '+ ' + n))) : null),

    h('div', { class: 'card' }, h('h3', {}, icon('layers'), 'What to import'),
      h('div', { class: 'checks' }, ITEMS.map(([k, l]) => {
        const n = sc.counts[k === 'saves' ? 'saves' : k] ?? (k === 'options' ? sc.options : k === 'servers' ? sc.servers : 0);
        const has = typeof n === 'boolean' ? n : n > 0;
        return toggle(`${l}${typeof n === 'number' ? ` (${n})` : ''}`, !!pick[k] && has, v => (pick[k] = v), has ? '' : 'Nothing found');
      })),
      toggle('Skip incompatible mods (recommended)', skipBad, v => (skipBad = v), 'Only copies mods that match the profile loader'),
      toggle('Create a new profile for this import', newProfile, v => { newProfile = v; render(); },
        newProfile ? `Uses ${best.mc || 'default'} ${['quilt', 'forge'].includes(best.loader) ? best.loader : 'fabric'}${sc.ramGB || best.ramGB ? ' and ' + (sc.ramGB || best.ramGB) + ' GB RAM' : ''}` : `Imports into "${mine?.name}"`),
      h('button', { class: 'btn', id: 'runimp', onclick: () => run(best) }, icon('download'), 'Import now')));
}

async function run(best) {
  const btn = $('#runimp'); btn.disabled = true;
  try {
    let target = cur();
    if (newProfile) {
      const p = await nexo.newProfile();
      p.name = 'Imported ' + new Date().toLocaleDateString();
      if (best.mc) p.mc = best.mc;
      p.loader = ['quilt', 'forge'].includes(best.loader) ? best.loader : 'fabric';
      const ram = scanned.ramGB || best.ramGB; if (ram) p.ramGB = ram;
      S.profiles.push(p); S.cur = p.id; target = p;
    }
    cancelPersist();
    await nexo.saveProfiles(S.profiles);
    const r = await nexo.runImport({ root: scanned.root, profileId: target.id, items: pick, skipIncompatible: skipBad });
    hooks.all();
    const c = r.copied;
    toast(`Imported: ${c.mods ?? 0} mods${r.skipped.mods ? ` (${r.skipped.mods} skipped)` : ''}, ${c.resourcepacks ?? 0} packs, ${c.saves ?? 0} worlds${r.replaced?.length ? `, ${r.replaced.length} replaced` : ''}${r.duplicates?.length ? `, ${r.duplicates.length} duplicates skipped` : ''}`, r.warnings?.length ? 'warn' : 'ok');
    showReport('Import summary', r);
  } catch (e) { toast('Import failed: ' + errMsg(e), 'err'); }
  btn.disabled = false;
}
