import { $, h, icon, toast, errMsg, size, confirmBox } from '../ui.js';
import { cur } from '../state.js';
import { manageWorld, shareDialog, skinLibrary } from './worldtools.js';

const FOLDERS = [['saves', 'Worlds'], ['screenshots', 'Screenshots'], ['backups', 'Backups'], ['mods', 'Mods'], ['resourcepacks', 'Resource packs'], ['shaderpacks', 'Shaders']];
let shots = [];

export function mount(root) {
  root.append(
    h('div', { class: 'row wrap' }, FOLDERS.map(([k, l]) =>
      h('button', { class: 'btn ghost sm', onclick: () => nexo.openSub(cur().id, k) }, icon('folder'), l))),
    h('div', { class: 'row wrap' },
      h('button', { class: 'btn ghost sm', onclick: shareDialog }, icon('share-2'), 'Share profile'),
      h('button', { class: 'btn ghost sm', onclick: skinLibrary }, icon('shirt'), 'Skin and cape library')),
    h('div', { class: 'card' },
      h('div', { class: 'card-head' }, h('h3', {}, icon('globe'), 'Worlds'), h('button', { class: 'btn ghost sm', onclick: renderWorlds }, icon('refresh'), 'Refresh')),
      h('div', { class: 'list', id: 'worlds' })),
    h('div', { class: 'card' },
      h('div', { class: 'card-head' }, h('h3', {}, icon('archive'), 'Backups'), h('button', { class: 'btn ghost sm', onclick: renderBackups }, icon('refresh'), 'Refresh')),
      h('div', { class: 'list', id: 'backups' })),
    h('div', { class: 'card' },
      h('div', { class: 'card-head' }, h('h3', {}, icon('camera'), 'Screenshots'), h('button', { class: 'btn ghost sm', onclick: renderShots }, icon('refresh'), 'Refresh')),
      h('div', { class: 'shots', id: 'shots' })));
}

export function onShow() { renderWorlds(); renderBackups(); renderShots(); }

async function renderWorlds() {
  const p = cur(); const box = $('#worlds'); if (!p) return;
  const list = await nexo.worlds(p.id);
  box.replaceChildren();
  if (!list.length) box.append(h('div', { class: 'empty' }, 'No worlds yet - play or import some'));
  for (const w of list) {
    const btn = h('button', { class: 'btn ghost sm', onclick: async () => {
      btn.disabled = true; btn.textContent = 'Backing up...';
      try { const f = await nexo.backupWorld(p.id, w.name); toast('Backup saved: ' + f, 'ok'); renderBackups(); }
      catch (e) { toast(errMsg(e), 'err'); }
      btn.disabled = false; btn.textContent = 'Backup';
    } }, 'Backup');
    box.append(h('div', { class: 'item' }, h('div', { class: 'ph' }, icon('globe', 18)),
      h('div', { class: 't' }, h('b', {}, w.name), h('small', {}, `${size(w.size)} - played ${new Date(w.mtime).toLocaleDateString()}`)),
      h('button', { class: 'btn ghost sm', onclick: () => manageWorld(w, renderWorlds) }, 'Manage'), btn));
  }
}

async function renderBackups() {
  const p = cur(); const box = $('#backups'); if (!p || !box) return;
  const list = await nexo.listBackups(p.id);
  box.replaceChildren();
  if (!Array.isArray(list) || !list.length) return box.append(h('div', { class: 'empty' }, 'No backups yet'));
  for (const b of list) {
    const act = (fn, msg) => async () => { try { await fn(); toast(msg, 'ok'); } catch (e) { toast(errMsg(e), 'err'); } renderBackups(); renderWorlds(); };
    box.append(h('div', { class: 'item' }, h('div', { class: 'ph' }, icon('archive', 18)),
      h('div', { class: 't' }, h('b', {}, b.world), h('small', {}, `${size(b.size)} - ${new Date(b.mtime).toLocaleString()}`)),
      h('button', { class: 'btn ghost sm', onclick: () => confirm(`Restore "${b.world}"? Your current copy is backed up first. Close Minecraft before restoring.`) && act(() => nexo.restoreBackup(p.id, b.file), 'Restored')() }, 'Restore'),
      h('button', { class: 'icon-btn', title: 'Delete backup', onclick: act(() => nexo.deleteBackup(p.id, b.file), 'Deleted') }, icon('trash'))));
  }
}

async function renderShots() {
  const p = cur(); const box = $('#shots'); if (!p) return;
  shots = await nexo.screenshots(p.id);
  box.replaceChildren();
  if (!shots.length) box.append(h('div', { class: 'empty', style: 'grid-column:1/-1' }, 'No screenshots yet (press F2 in game)'));
  shots.forEach((s, i) =>
    box.append(h('div', { class: 'shot', title: 'Open', onclick: () => openShot(i) },
      s.thumb ? h('img', { loading: 'lazy', decoding: 'async', src: s.thumb, alt: '' }) : h('div', { class: 'ph', style: 'width:100%;height:110px' }),
      h('small', {}, s.file))));
}

async function openShot(i) {
  const p = cur();
  const img = h('img', { alt: '' });
  const title = h('b', {});
  let idx = i;
  const ov = h('div', { class: 'lightbox', onclick: e => { if (e.target === ov) close(); } });
  const close = () => { ov.remove(); removeEventListener('keydown', key); };
  const key = e => { if (e.key === 'Escape') close(); else if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'ArrowRight') go(1); };
  const go = d => { const n = idx + d; if (n >= 0 && n < shots.length) { idx = n; show(); } };
  const show = async () => {
    const s = shots[idx]; title.textContent = `${s.file}  (${idx + 1}/${shots.length})`;
    img.src = s.thumb || '';
    try { img.src = await nexo.shotFull(p.id, s.file); } catch (e) { toast(errMsg(e), 'err'); }
  };
  const act = (label, ic, fn, cls = 'ghost') => h('button', { class: 'btn sm ' + cls, onclick: async () => { try { await fn(); } catch (e) { toast(errMsg(e), 'err'); } } }, icon(ic), label);
  ov.append(img, h('div', { class: 'row wrap' }, title),
    h('div', { class: 'row wrap' },
      act('Prev', 'chevron-left', () => go(-1)), act('Next', 'chevron-right', () => go(1)),
      act('Copy image', 'copy', async () => { await nexo.copyShot(p.id, shots[idx].file); toast('Image copied - paste it anywhere to share', 'ok'); }),
      act('Save as...', 'save', async () => { if (await nexo.saveShotAs(p.id, shots[idx].file)) toast('Saved', 'ok'); }),
      act('Show in folder', 'folder', () => nexo.showScreenshot(p.id, shots[idx].file)),
      act('Delete', 'trash', async () => {
        const ok = await confirmBox('Delete screenshot?', shots[idx].file + ' will be moved to the recycle bin.', { okLabel: 'Delete' });
        if (!ok) return;
        await nexo.deleteShot(p.id, shots[idx].file);
        shots.splice(idx, 1);
        if (!shots.length) { close(); renderShots(); return; }
        idx = Math.min(idx, shots.length - 1); show(); renderShots();
      }, 'ghost danger'),
      act('Close', 'x', close, '')));
  document.body.append(ov);
  addEventListener('keydown', key);
  show();
}
