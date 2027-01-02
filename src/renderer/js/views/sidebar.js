import { $, h, icon, toast, errMsg, askText, confirmBox } from '../ui.js';
import { tr } from '../i18n.js';
import { removeProfile } from './profileActions.js';
import { S, hooks, persist } from '../state.js';
import { openSkin } from '../skin.js';

let dragId = null;

// Moves the dragged profile to where it was dropped.
function reorder(to) {
  const from = S.profiles.findIndex(p => p.id === dragId), at = S.profiles.findIndex(p => p.id === to);
  if (from < 0 || at < 0 || from === at) return;
  S.profiles.splice(at, 0, ...S.profiles.splice(from, 1));
  persist(); render();
}

// Right-click (or the menu key) on a profile.
function menu(e, p) {
  e.preventDefault();
  document.querySelector('.ctx')?.remove();
  const close = () => { m.remove(); removeEventListener('pointerdown', outside, true); removeEventListener('keydown', esc, true); };
  const outside = ev => { if (!m.contains(ev.target)) close(); };
  const esc = ev => { if (ev.key === 'Escape') close(); };
  const item = (ic, label, run, cls = '') => h('button', { role: 'menuitem', class: cls, onclick: async () => {
    close(); try { await run(); } catch (err) { toast(errMsg(err), 'err'); }
  } }, icon(ic), label);
  const m = h('div', { class: 'ctx', role: 'menu' },
    item('file-text', 'Rename', async () => {
      const name = (await askText('Rename profile', '', p.name, 'Save'))?.trim();
      if (name) { p.name = name.slice(0, 60); persist(); hooks.all(); }
    }),
    item('copy', 'Duplicate', async () => {
      await nexo.saveProfiles(S.profiles);
      const c = await nexo.cloneProfile(p.id); S.profiles.push(c); S.cur = c.id; persist(); hooks.all(); toast('Profile cloned', 'ok');
    }),
    item('folder', 'Open folder', () => nexo.openFolder(p.id)),
    item('trash', 'Delete profile', () => removeProfile(p), 'del'));
  document.body.append(m);
  const box = e.currentTarget?.getBoundingClientRect();
  const x = e.clientX || box.left + 20, y = e.clientY || box.bottom;
  m.style.left = Math.min(x, innerWidth - m.offsetWidth - 8) + 'px';
  m.style.top = Math.min(y, innerHeight - m.offsetHeight - 8) + 'px';
  addEventListener('pointerdown', outside, true); addEventListener('keydown', esc, true);
  m.firstChild.focus();
}

let opener;
export function closeManager() {
  if ($('#manager').hidden) return;
  $('#manager').hidden = $('#curtain').hidden = true;
  $('#account-toggle').setAttribute('aria-expanded', 'false');
  $('.main').inert = $('#tabs').inert = false;
  opener?.focus();
}

function pane(accounts) {
  $('.account').hidden = !accounts;
  $('.profile-pane').hidden = accounts;
  $('#accounts-tab').setAttribute('aria-pressed', String(accounts));
  $('#profiles-tab').setAttribute('aria-pressed', String(!accounts));
}

export function openManager(target) {
  if (!$('#manager').hidden) return closeManager();
  pane(target === 'accounts');
  opener = document.activeElement;
  $('#manager').hidden = $('#curtain').hidden = false;
  $('#account-toggle').setAttribute('aria-expanded', 'true');
  $('.main').inert = $('#tabs').inert = true;
  $('#dismiss').focus();
}

export function mount() {
  $('#account-toggle').append(icon('chevron-right', 15));
  $('#account-toggle').onclick = () => openManager('accounts');
  $('#profiles-tab').onclick = () => pane(false);
  $('#accounts-tab').onclick = () => pane(true);
  const profile = $('#active-profile');
  profile.prepend(icon('layers', 16));
  profile.append(icon('chevron-right', 15));
  profile.onclick = openManager;
  $('#dismiss').append(icon('x'));
  $('#dismiss').onclick = $('#curtain').onclick = closeManager;
  addEventListener('keydown', e => {
    if (e.key === 'Escape' && !document.querySelector('.overlay,.ctx')) closeManager();
  });
  $('#psearch').oninput = render;
  $('#impp').append(icon('download'));
  $('#addp').append(icon('plus'));

  $('#addp').onclick = async () => {
    const p = await nexo.newProfile();
    p.name = 'New profile';
    S.profiles.push(p); S.cur = p.id; persist(); hooks.all(); closeManager();
  };
  $('#impp').onclick = async () => {
    try {
      const p = await nexo.importProfile();
      if (p) { S.profiles.push(p); S.cur = p.id; persist(); hooks.all(); closeManager(); toast('Profile imported', 'ok'); }
    } catch (e) { toast('Import failed: ' + errMsg(e), 'err'); }
  };
  $('#skinbtn').prepend(icon('shirt'));
  $('#rmacc').append(icon('trash'));
  $('#offadd').prepend(icon('plus',16));
  $('#skinbtn').onclick = openSkin;
  $('#login').onclick = async () => {
    try { S.acct = await nexo.login(); render(); toast('Signed in', 'ok'); if (S.acct.secureStorage === false) toast('No system keyring found: you will need to sign in again after restarting NexoMC', ''); }
    catch (e) { toast('Login failed: ' + errMsg(e), 'err'); }
  };
  $('#offline-form').onsubmit = async e => {
    e.preventDefault();
    try { S.acct = await nexo.addOffline($('#offname').value); $('#offname').value = ''; render(); toast('Offline account added', 'ok'); }
    catch (e) { toast(errMsg(e), 'err'); }
  };
  $('#rmacc').onclick = async () => {
    const a = S.acct.list.find(x => x.id === S.acct.active);
    if (!a || !await confirmBox('Remove', a.name, { okLabel: 'Remove' })) return;
    try { S.acct = await nexo.removeAccount(a.id); render(); }
    catch (e) { toast(errMsg(e), 'err'); }
  };
}

export function render() {
  $('#active-profile span:not(.ico)').textContent = S.profiles.find(p => p.id === S.cur)?.name || '';
  const list = $('#plist'); list.replaceChildren();
  const search = $('#psearch'); search.hidden = S.profiles.length < 5;
  const q = search.hidden ? '' : search.value.trim().toLowerCase();
  for (const p of S.profiles.filter(p => `${p.name} ${p.loader} ${p.mc}`.toLowerCase().includes(q)))
    list.append(h('div', { class: 'pi' + (p.id === S.cur ? ' sel' : ''), draggable: 'true', tabindex: 0,
      oncontextmenu: e => menu(e, p),
      onkeydown: e => { if (e.key === 'Enter' && e.target === e.currentTarget) { S.cur = p.id; hooks.all(); closeManager(); } },
      ondragstart: e => { dragId = p.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', p.id); },
      ondragover: e => { if (dragId) e.preventDefault(); },
      ondrop: e => { e.preventDefault(); reorder(p.id); },
      ondragend: () => { dragId = null; },
      onclick: () => { S.cur = p.id; hooks.all(); closeManager(); } },
      h('span', { class: 'pdot ' + p.loader, title: p.loader, style: p.color ? `background-color:${p.color}` : '' }),
      h('div', { class: 'pt' }, h('b', {}, p.name), h('small', {}, `${p.loader} ${p.mc} - ${p.ramGB} GB`)),
      h('button', { class: 'icon-btn x', title: 'Delete profile', onclick: e => { e.stopPropagation(); removeProfile(p); } }, icon('trash'))));

  const a = S.acct.list.find(x => x.id === S.acct.active);
  $('#user-name').textContent = a?.name || tr('No account');
  $('#user-type').textContent = a ? (a.offline ? tr('offline') : 'Microsoft') : '';
  $('.user-tools').hidden = !a;
  $('#skinbtn').hidden = !a?.offline;
  const others = S.acct.list.filter(x => x.id !== a?.id);
  $('#switch-users').replaceChildren(...others.map(user => {
    const button = h('button', { class: 'switch-user', onclick: async () => {
      try { S.acct = await nexo.selectAccount(user.id); render(); }
      catch (e) { toast(errMsg(e), 'err'); }
    } }, icon('user-round'), h('b', {}), h('small', {}, user.offline ? 'offline' : 'Microsoft'), icon('chevron-right', 15));
    $('b', button).textContent = user.name;
    return button;
  }));
  $('#account-toggle span').textContent = a?.name || tr('No account');
  const portrait = $('#account-toggle img');
  const av = $('#avatar');
  portrait.src = 'assets/mark.svg';
  av.onload = () => { portrait.src = av.src; };
  av.onerror = () => { av.onerror = null; av.src = 'assets/mark.svg'; };
  av.src = a ? `https://mc-heads.net/avatar/${a.offline ? a.name : a.id}/64` : 'assets/mark.svg';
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
