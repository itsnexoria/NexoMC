import { $, h, icon, toast, errMsg } from '../ui.js';
import { removeProfile } from './profileActions.js';
import { S, hooks, persist } from '../state.js';
import { openSkin } from '../skin.js';

export function mount() {
  $('#impp').append(icon('download'));
  $('#addp').append(icon('plus'));

  $('#addp').onclick = async () => {
    const p = await nexo.newProfile();
    p.name = 'New profile';
    S.profiles.push(p); S.cur = p.id; persist(); hooks.all();
  };
  $('#impp').onclick = async () => {
    try {
      const p = await nexo.importProfile();
      if (p) { S.profiles.push(p); S.cur = p.id; persist(); hooks.all(); toast('Profile imported', 'ok'); }
    } catch (e) { toast('Import failed: ' + errMsg(e), 'err'); }
  };
  $('#skinbtn').append(icon('shirt'));
  $('#skinbtn').onclick = openSkin;
  $('#login').onclick = async () => {
    try { S.acct = await nexo.login(); render(); toast('Signed in', 'ok'); if (S.acct.secureStorage === false) toast('No system keyring found: you will need to sign in again after restarting NexoMC', ''); }
    catch (e) { toast('Login failed: ' + errMsg(e), 'err'); }
  };
  $('#offadd').onclick = async () => {
    try { S.acct = await nexo.addOffline($('#offname').value); $('#offname').value = ''; render(); toast('Offline account added', 'ok'); }
    catch (e) { toast(errMsg(e), 'err'); }
  };
  $('#offname').onkeydown = e => { if (e.key === 'Enter') $('#offadd').click(); };
  $('#accsel').onchange = async e => { S.acct = await nexo.selectAccount(e.target.value); render(); };
  $('#rmacc').onclick = async () => { if (S.acct.active) { S.acct = await nexo.removeAccount(S.acct.active); render(); } };
}

export function render() {
  const list = $('#plist'); list.replaceChildren();
  for (const p of S.profiles)
    list.append(h('div', { class: 'pi' + (p.id === S.cur ? ' sel' : ''),  onclick: () => { S.cur = p.id; hooks.all(); } },
      h('span', { class: 'pdot', style: p.color ? `background:${p.color};color:${p.color}` : 'color:var(--acc)' }),
      h('div', { class: 'pt' }, h('b', {}, p.name), h('small', {}, `${p.loader} ${p.mc} - ${p.ramGB} GB`)),
      h('button', { class: 'icon-btn x', title: 'Delete profile', onclick: e => { e.stopPropagation(); removeProfile(p); } }, icon('trash'))));

  const sel = $('#accsel'); sel.replaceChildren();
  if (!S.acct.list.length) sel.append(h('option', {}, 'No account'));
  for (const a of S.acct.list)
    sel.append(h('option', { value: a.id, selected: a.id === S.acct.active }, a.name + (a.offline ? ' (offline)' : '')));

  const a = S.acct.list.find(x => x.id === S.acct.active);
  const av = $('#avatar');
  av.src = a ? `https://mc-heads.net/avatar/${a.offline ? a.name : a.id}/34` : '';
  if (a && a.offline) nexo.getSkin(a.id).then(sk => { if (sk.skin && S.acct.active === a.id) localHead(sk.skin).then(u => { if (u) av.src = u; }); }).catch(() => {});
}

// Head (with hat layer) of a skin PNG as a data URL.
function localHead(src) {
  return new Promise(res => {
    const i = new Image();
    i.onload = () => {
      const k = i.width / 64, c = document.createElement('canvas'); c.width = c.height = 34;
      const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
      g.drawImage(i, 8 * k, 8 * k, 8 * k, 8 * k, 0, 0, 34, 34);
      g.drawImage(i, 40 * k, 8 * k, 8 * k, 8 * k, 0, 0, 34, 34);
      res(c.toDataURL());
    };
    i.onerror = () => res(null); i.src = src;
  });
}
