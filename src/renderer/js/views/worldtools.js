// Modals for world management, datapacks, world map, resource-pack order, share codes and the skin/cape library.
import { h, icon, toast, errMsg, size, confirmBox, showModal, askText } from '../ui.js';
import { S, cur, hooks } from '../state.js';

const run = async (fn, ok) => { try { const r = await fn(); if (ok) toast(ok, 'ok'); return r; } catch (e) { toast(errMsg(e), 'err'); } };
const btn = (label, ic, fn, cls = 'ghost') => h('button', { class: 'btn sm ' + cls, onclick: fn }, icon(ic), label);
const close = el => el.closest('.overlay')?.remove();
const stat = (k, v) => v == null || v === '' ? null : h('div', { class: 'row tight' }, h('small', { class: 'muted' }, k + ':'), h('small', {}, String(v)));

export async function manageWorld(w, refresh) {
  const p = cur();
  const info = await run(() => nexo.worldInfo(p.id, w.name));
  if (!info) return;
  const body = h('div', { class: 'list' });
  const root = h('div', {},
    h('div', { class: 'row wrap' }, info.icon ? h('img', { src: info.icon, alt: '', width: 48, height: 48 }) : null, h('b', {}, info.levelName)),
    stat('Version', info.version), stat('Mode', [info.gameMode, info.difficulty, info.hardcore ? 'hardcore' : ''].filter(Boolean).join(' / ')),
    stat('Seed', info.seed), stat('Spawn', `${info.spawn.x}, ${info.spawn.y}, ${info.spawn.z}`),
    info.player ? stat('Player', `${info.player.x.toFixed(0)}, ${info.player.y.toFixed(0)}, ${info.player.z.toFixed(0)}`) : null,
    h('div', { class: 'row wrap' },
      btn('Rename', 'save', async e => { const n = await askText('Rename world', 'Close Minecraft first.', w.name, 'Rename'); if (n && await run(() => nexo.renameWorld(p.id, w.name, n), 'Renamed')) { close(e.currentTarget); refresh(); } }),
      btn('Duplicate', 'copy', async e => { if (await run(() => nexo.duplicateWorld(p.id, w.name), 'Duplicated')) { close(e.currentTarget); refresh(); } }),
      btn('Export', 'upload', () => run(async () => { const r = await nexo.exportWorld(p.id, w.name); if (r) toast(`Exported (${size(r.size)})`, 'ok'); })),
      btn('World map', 'globe', () => worldMap(w.name)),
      btn('Delete', 'trash-2', async e => {
        if (!await confirmBox(`Delete "${w.name}"?`, 'The world is moved to the recycle bin when possible.', { okLabel: 'Delete' })) return;
        if (await run(() => nexo.deleteWorld(p.id, w.name), 'Deleted')) { close(e.currentTarget); refresh(); }
      }, 'ghost danger')),
    h('h4', {}, 'Data packs'), body);
  showModal(`World: ${w.name}`, [root], [], 'wide');
  renderDatapacks(body, w.name);
}

async function renderDatapacks(box, world) {
  const p = cur();
  const list = await run(() => nexo.listDatapacks(p.id, world)) || [];
  box.replaceChildren(...(list.length ? list.map(d =>
    h('div', { class: 'item' + (d.enabled ? '' : ' off') }, d.icon ? h('img', { src: d.icon, alt: '' }) : h('div', { class: 'ph' }, icon('package', 18)),
      h('div', { class: 't' }, h('b', {}, d.file), h('small', {}, d.description || (d.dir ? 'folder' : size(d.size)))),
      h('button', { class: 'btn ghost sm', onclick: async () => { await run(() => nexo.toggleDatapack(p.id, world, d.file, !d.enabled)); renderDatapacks(box, world); } }, d.enabled ? 'Disable' : 'Enable'),
      h('button', { class: 'icon-btn', title: 'Remove', onclick: async () => { await run(() => nexo.removeDatapack(p.id, world, d.file)); renderDatapacks(box, world); } }, icon('trash')))) : [h('div', { class: 'empty' }, 'No data packs')]),
    btn('Add data pack (.zip)', 'plus', async () => { await run(() => nexo.addDatapacks(p.id, world)); renderDatapacks(box, world); }));
}

async function worldMap(world) {
  const p = cur();
  const img = h('img', { alt: '', style: 'width:100%;image-rendering:pixelated' });
  const note = h('small', { class: 'muted' }, 'Rendering...');
  showModal(`Map: ${world}`, [note, img], [], 'wide');
  const r = await run(() => nexo.worldMap(p.id, world, { radius: 32 }));
  if (!r) return note.remove();
  img.src = r.png;
  note.textContent = `${r.chunks} chunks - top-left block ${r.originX}, ${r.originZ}` + (r.unsupported ? ` - ${r.unsupported} chunks in an unsupported format` : '');
}

// Resource packs: choose what is active and in which order (top = highest priority).
export async function packOrder(onDone) {
  const p = cur();
  const st = await run(() => nexo.listRpacks(p.id));
  if (!st) return;
  let active = st.active.map(a => a.file);
  const all = [...st.active, ...st.available];
  const box = h('div', { class: 'list' });
  const paint = () => {
    const rows = [...active.map(f => all.find(a => a.file === f)), ...all.filter(a => !active.includes(a.file))];
    box.replaceChildren(...rows.map(a => {
      const on = active.includes(a.file), i = active.indexOf(a.file);
      const mv = d => () => { const j = i + d; if (j < 0 || j >= active.length) return; [active[i], active[j]] = [active[j], active[i]]; paint(); };
      return h('div', { class: 'item' + (on ? '' : ' off') }, a.icon ? h('img', { src: a.icon, alt: '' }) : h('div', { class: 'ph' }, icon('image', 18)),
        h('div', { class: 't' }, h('b', {}, a.file), h('small', {}, on ? `priority ${i + 1}` : 'not active')),
        on ? h('button', { class: 'icon-btn', title: 'Higher priority', onclick: mv(-1) }, icon('chevron-left')) : null,
        on ? h('button', { class: 'icon-btn', title: 'Lower priority', onclick: mv(1) }, icon('chevron-right')) : null,
        h('button', { class: 'btn ghost sm', onclick: () => { active = on ? active.filter(f => f !== a.file) : [a.file, ...active]; paint(); } }, on ? 'Disable' : 'Enable'));
    }));
  };
  paint();
  showModal('Resource pack order', [h('p', { class: 'muted' }, 'Top of the list wins. Close Minecraft before saving.'), box],
    [{ label: 'Save order', run: async () => { if (await run(() => nexo.setRpacks(p.id, active), 'Pack order saved')) onDone && onDone(); } }]);
}

export async function shareDialog() {
  const p = cur();
  const out = h('textarea', { class: 'input', rows: 4, readonly: true, placeholder: 'Press "Create code"' });
  const inp = h('textarea', { class: 'input', rows: 3, placeholder: 'Paste a nexo1:... code here' });
  showModal('Share a profile', [
    h('p', { class: 'muted' }, 'A share code holds this profile\'s settings and the Modrinth mods NexoMC installed. It contains no files, paths or accounts.'),
    out,
    h('div', { class: 'row' },
      btn('Create code', 'share-2', async () => { const r = await run(() => nexo.shareCode(p.id)); if (r) { out.value = r.code; toast(`${r.mods} mods included`, 'ok'); } }),
      btn('Copy', 'copy', () => out.value && navigator.clipboard.writeText(out.value).then(() => toast('Copied', 'ok')))),
    h('h4', {}, 'Import a code'), inp,
    btn('Import', 'download', async e => {
      const r = await run(() => nexo.importShareCode(inp.value));
      if (!r) return;
      S.profiles = await nexo.getProfiles(); S.cur = r.profile.id; hooks.all();
      toast(`Profile created. Installing ${r.mods.length} mods...`, 'ok');
      close(e.currentTarget);
      for (const m of r.mods) { try { await nexo.installContent(r.profile.id, m, 'mod'); } catch { /* one missing mod must not stop the rest */ } }
      toast('Shared profile ready', 'ok');
    }, '')]);
}

export async function skinLibrary() {
  const acct = S.acct.list.find(a => a.id === S.acct.active);
  const microsoft = acct && !acct.offline;
  const box = h('div', { class: 'list' }), msBox = h('div', { class: 'list' });
  const model = h('select', { class: 'input sm', title: 'Arm model for skins you add or upload', style: 'width:auto;flex:none' }, h('option', { value: 'classic' }, 'Classic'), h('option', { value: 'slim' }, 'Slim'));
  const thumb = src => h('img', { src, alt: '', width: 40, style: 'image-rendering:pixelated' });
  const row = ({ img, name, sub, use, rename, remove }) => h('div', { class: 'item' }, thumb(img),
    h('div', { class: 't' }, h('b', {}, name), sub ? h('small', {}, sub) : null),
    use ? h('button', { class: 'btn sm', onclick: use }, 'Use') : null,
    h('button', { class: 'icon-btn', title: 'Rename', onclick: async () => { const n = await askText('Rename', '', name, 'Save'); if (n) { await run(() => rename(n)); paint(); } } }, icon('file-text')),
    h('button', { class: 'icon-btn', title: 'Remove', onclick: async () => { await run(remove); paint(); } }, icon('trash')));
  const byName = (label, title, add) => btn(label, 'user-plus', async () => { const n = await askText(title, '', '', 'Add'); if (n) { await run(() => add(n)); paint(); } });
  const paint = async () => {
    const [skins, capes] = await Promise.all([run(() => nexo.skinLibrary()), run(() => nexo.capeLibrary())]);
    box.replaceChildren(...[
      h('h4', {}, 'Skins'),
      ...(skins || []).map(s => row({ img: s.skin, name: s.name, sub: s.model,
        use: acct && (async () => { await run(() => nexo.applySkin(acct.id, s.id), 'Skin applied'); if (microsoft) paintMs(); }),
        rename: n => nexo.renameSkin(s.id, n), remove: () => nexo.removeSkin(s.id) })),
      h('div', { class: 'row wrap' }, model,
        btn('Add from file', 'plus', async () => { await run(() => nexo.addSkinFile('', model.value)); paint(); }),
        byName('Add by username', 'Skin from username', n => nexo.addSkinName(n)),
        acct ? btn('Save my current skin', 'save', async () => { if (await run(() => nexo.addSkinAccount(acct.id, ''), 'Skin saved')) paint(); }) : null),
      h('h4', {}, 'Capes'),
      ...(capes || []).map(c => row({ img: c.cape, name: c.name,
        use: acct && !microsoft && (() => run(() => nexo.applyCapeLib(acct.id, c.id), 'Cape applied')),
        rename: n => nexo.renameCapeLib(c.id, n), remove: () => nexo.removeCapeLib(c.id) })),
      h('div', { class: 'row wrap' },
        btn('Add from file', 'plus', async () => { await run(() => nexo.addCapeLibFile('')); paint(); }),
        byName('Add by username', 'Cape from username', n => nexo.addCapeName(n)),
        acct && !microsoft ? btn('Save my current cape', 'save', async () => { if (await run(() => nexo.addCapeAccount(acct.id), 'Cape saved')) paint(); }) : null)].filter(Boolean));
  };
  // Microsoft account: skin upload / reset and the capes the account owns (network, so painted separately)
  async function paintMs() {
    const st = await run(() => nexo.msSkin(acct.id));
    const cape = async id => { if (await run(() => nexo.msCape(acct.id, id), id ? 'Cape changed' : 'Cape hidden')) paintMs(); };
    msBox.replaceChildren(...[
      h('h4', {}, 'Microsoft account'),
      h('div', { class: 'row wrap' },
        btn('Upload skin to my account', 'upload', async () => { if (await run(() => nexo.msUpload(acct.id, model.value))) { toast('Skin uploaded', 'ok'); paintMs(); } }),
        btn('Reset to default skin', 'refresh', async () => { if (await confirmBox('Reset skin?', 'Your Minecraft account goes back to its default skin.', { okLabel: 'Reset' }) && await run(() => nexo.msReset(acct.id), 'Skin reset')) paintMs(); })),
      st?.capes.length ? h('div', { class: 'row wrap' },
        ...st.capes.map(c => btn(c.name, c.active ? 'check' : 'flag', () => cape(c.id), c.active ? '' : 'ghost')),
        st.capes.some(c => c.active) ? btn('No cape', 'x', () => cape(null)) : null) : null].filter(Boolean));
  }
  showModal('Skin and cape library', microsoft ? [box, msBox] : [box], [], 'wide');
  paint();
  if (microsoft) paintMs();
}
