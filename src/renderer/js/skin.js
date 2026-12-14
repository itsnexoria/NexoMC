import { $, h, icon, toast, errMsg, showModal } from './ui.js';
import { S } from './state.js';
import { buildPlayer, spin } from './skin3d.js';

export async function openSkin() {
  const a = S.acct.list.find(x => x.id === S.acct.active);
  if (!a) return toast('Add an account first', 'err');
  if (!a.offline) return toast('Skins here are for offline accounts - Microsoft accounts use their own skin', 'err');
  let data = await nexo.getSkin(a.id);
  const stage = h('div', { class: 'stage' });
  const note = h('small', { class: 'muted' });
  const nameIn = h('input', { class: 'input', placeholder: 'Copy skin from a Minecraft username' });

  const draw = async () => {
    stage.replaceChildren();
    if (!data.skin) { stage.append(h('div', { class: 'muted', style: 'text-align:center;padding:20px' }, 'No custom skin yet - upload one or copy it from a username')); return; }
    try { const n = await buildPlayer(data.skin, { slim: data.model === 'slim', cape: data.cape }); stage.append(n); spin(stage, n); }
    catch (e) { stage.append(h('div', { class: 'muted' }, errMsg(e))); }
    note.textContent = `${data.model === 'slim' ? 'Slim (Alex)' : 'Classic (Steve)'} arms${data.cape ? ' - cape on' : ''}`;
  };
  const run = fn => async () => { try { const r = await fn(); if (r) { data = r; draw(); seg(); } } catch (e) { toast(errMsg(e), 'err'); } };
  const segEl = h('div', { class: 'seg' });
  const seg = () => segEl.replaceChildren(...[['classic', 'Classic'], ['slim', 'Slim']].map(([k, l]) =>
    h('button', { class: data.model === k ? 'on' : '', onclick: run(() => nexo.setSkinModel(a.id, k)) }, l)));
  seg();

  showModal(`Skin - ${a.name}`, [
    h('div', { class: 'col2' }, stage,
      h('div', { style: 'display:flex;flex-direction:column;gap:12px' },
        h('div', { class: 'row wrap' },
          h('button', { class: 'btn', onclick: run(() => nexo.pickSkin(a.id, data.model)) }, icon('upload'), 'Upload skin (.png)'),
          h('button', { class: 'btn ghost', onclick: run(() => nexo.clearSkin(a.id, 'skin')) }, icon('trash'), 'Remove skin')),
        h('div', {}, h('small', { class: 'muted' }, 'Arm model'), segEl),
        h('div', { class: 'row' }, nameIn, h('button', { class: 'btn ghost', onclick: run(() => nexo.fetchSkin(a.id, nameIn.value)) }, icon('download'), 'Copy')),
        h('div', { class: 'row wrap' },
          h('button', { class: 'btn ghost', onclick: run(() => nexo.pickCape(a.id)) }, icon('flag'), 'Upload cape (.png)'),
          h('button', { class: 'btn ghost', onclick: run(() => nexo.clearSkin(a.id, 'cape')) }, 'Remove cape')),
        note,
        h('small', { class: 'muted' }, 'Applied at launch: a resource pack replaces the default skins (you always see yours) and, on Fabric/Quilt/Forge profiles, CustomSkinLoader is installed so your skin and cape show properly. Other players on an offline server only see it if they use the same loader.')))
  ], [], 'skin');
  draw();
}
