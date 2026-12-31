import { $, h, icon, toast, errMsg, dur, showModal, spark } from '../ui.js';
import { tr, code } from '../i18n.js';
import { S, hooks, cur, persist } from '../state.js';
import { openEditor, openStatus, openLocal } from './servers.js';

const stat = (label, id, ic) => h('div', { class: 'stat' }, icon(ic), h('div', {}, h('small', {}, label), h('b', { id })));

export function mount(root) {
  root.append(
    h('div', { class: 'hero' },
      h('div', { class: 'hero-tools' },
        h('button', { class: 'btn ghost sm', onclick: pickCover }, icon('image'), 'Change banner'),
        h('button', { class: 'btn ghost sm', id: 'nocover', onclick: () => { cur().cover = ''; persist(); render(); } }, 'Reset')),
      h('div', { class: 'sky', 'aria-hidden': 'true' },
        [1, 2, 3].map(() => h('i', { class: 'cloud' })), [1, 2, 3, 4, 5, 6, 7].map(() => h('i', { class: 'star-px' })), h('i', { class: 'comet' })),
      h('img', { class: 'hero-emblem', src: 'assets/island.svg', alt: '' }), h('div', { class: 'hero-body' },
      h('div', { class: 'chips', id: 'chips' }),
      h('h1', { id: 'hname' }),
      h('div', { class: 'row' },
        h('button', { class: 'btn big', id: 'play', onclick: play }),
        h('button', { class: 'btn danger', id: 'stop', hidden: true, onclick: () => { S.queue = 0; nexo.stop(); } }),
        h('button', { class: 'btn ghost', id: 'multi', onclick: pickAccounts }, icon('users'), 'Multi-launch'),
        h('button', { class: 'btn ghost', id: 'crash', hidden: true, onclick: () => crashHelp() }, icon('alert'), 'Crash report')),
      h('div', { class: 'progress' },
        h('div', { class: 'bar', id: 'bar' }, h('i')),
        h('span', { class: 'muted', id: 'status' }, 'Ready')))),

    h('div', { class: 'card', id: 'running', hidden: true },
      h('div', { class: 'card-head' }, h('h3', {}, icon('users'), 'Running clients')),
      h('div', { class: 'list', id: 'clients' })),

    h('div', { class: 'stats' }, stat('Playtime', 's-time', 'clock'), stat('Launches', 's-launch', 'rocket'), stat('Memory', 's-ram', 'memory-stick'), stat('Loader', 's-loader', 'layers')),

    h('div', { class: 'card' },
      h('div', { class: 'card-head' }, h('h3', {}, icon('log-in'), 'Auto-join on launch')),
      h('input', { class: 'input', id: 'server', placeholder: 'play.example.com:25565 (leave empty to open the main menu)',
        oninput: e => { cur().server = e.target.value.trim(); persist(); } })),

    h('div', { class: 'card' },
      h('div', { class: 'card-head' }, h('h3', {}, icon('file-text'), 'Notes')),
      h('textarea', { class: 'input', id: 'notes', rows: 3, maxlength: 4000, placeholder: 'Coordinates, seeds, to-do list... saved with this profile',
        oninput: e => { cur().notes = e.target.value; persist(); } })),

    h('div', { class: 'card' },
      h('div', { class: 'card-head' }, h('h3', {}, icon('server'), 'Servers'),
        h('div', { class: 'row tight wrap' },
          h('button', { class: 'btn ghost sm', onclick: openStatus }, icon('activity'), 'Status'),
          h('button', { class: 'btn ghost sm', onclick: openEditor }, icon('file-text'), 'Game list'),
          h('button', { class: 'btn ghost sm', onclick: openLocal }, icon('hard-drive'), 'Local server'),
          h('button', { class: 'btn ghost sm', onclick: () => renderServers(true) }, icon('refresh'), 'Refresh pings'))),
      h('div', { class: 'list', id: 'slist' }),
      h('div', { class: 'row' },
        h('input', { class: 'input', id: 'sname', placeholder: 'Name' }),
        h('input', { class: 'input', id: 'saddr', placeholder: 'address:port' }),
        h('button', { class: 'btn', onclick: addServer }, 'Add'))),

    h('div', { class: 'card' },
      h('div', { class: 'card-head' }, h('h3', {}, icon('users'), 'Friends'),
        h('button', { class: 'btn ghost sm', onclick: () => renderFriends(true) }, icon('refresh'), 'Refresh')),
      h('div', { class: 'list', id: 'friends' }),
      h('div', { class: 'row' },
        h('input', { class: 'input', id: 'fname', placeholder: 'Friend username', maxlength: 16, onkeydown: e => e.key === 'Enter' && addFriend() }),
        h('button', { class: 'btn', onclick: addFriend }, 'Add')),
      h('small', { class: 'muted' }, 'Online status comes from your saved servers, which only show some of their players.')),

    h('div', { class: 'card' },
      h('div', { class: 'card-head' }, h('h3', {}, icon('activity'), 'Launch & FPS history')),
      h('div', { id: 'hist' }))
  );
}

export function render() {
  const p = cur(); if (!p) return;
  $('#hname').textContent = p.name;
  $('#chips').replaceChildren(...[
    h('span', { class: 'chip' }, icon('gamepad-2'), 'Minecraft ' + p.mc),
    S.stats[p.id]?.last ? h('span', { class: 'chip' }, icon('clock'), `${tr('Played')} ${ago(S.stats[p.id].last)}`) : null,
    h('span', { class: 'chip' }, icon('layers'), p.loader),
    p.perfMods && ['fabric', 'forge'].includes(p.loader) ? h('span', { class: 'chip' }, icon('zap'), 'FPS mods') : null,
    p.menuTheme !== false ? h('span', { class: 'chip' }, icon('sparkles'), 'Menu theme') : null].filter(Boolean));

  const st = S.stats[p.id];
  $('#s-time').textContent = st ? dur(st.ms) : '0m';
  $('#s-launch').textContent = st ? st.launches : 0;
  $('#s-ram').textContent = p.ramGB + ' GB';
  $('#s-loader').textContent = p.loader;
  $('#server').value = p.server || '';
  $('#notes').value = p.notes || '';
  const hero = document.querySelector('.hero'), cover = /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(p.cover || '') ? p.cover : '';
  hero.classList.toggle('covered', !!cover);
  hero.style.backgroundImage = cover ? `url("${cover}")` : '';
  $('#nocover').hidden = !cover;

  const b = $('#play');
  b.replaceChildren(icon(S.launching ? 'stop' : 'play'), tr(S.launching ? 'CANCEL' : 'PLAY'));
  b.classList.toggle('danger', !!S.launching);
  const x = $('#stop');
  x.replaceChildren(icon('stop'), tr('STOP') + (S.count > 1 ? ` (${S.count})` : ''));
  x.hidden = !S.running || !!S.launching;
  $('#multi').disabled = !!S.launching || S.queue > 0;
  renderClients();
  renderServers();
  renderHistory();
  renderFriends();
}

const clock2 = ms => new Date(Math.max(0, ms)).toISOString().slice(11, 19);
function renderClients() {
  $('#running').hidden = !S.clients.length;
  $('#clients').replaceChildren(...S.clients.map(c => h('div', { class: 'item' }, h('div', { class: 'dot on' }),
    h('div', { class: 't' }, h('b', {}, c.name), h('small', {}, S.profiles.find(p => p.id === c.id)?.name || '')),
    h('span', { class: 'chip up', 'data-since': c.since }, clock2(Date.now() - c.since)),
    h('button', { class: 'btn sm danger', onclick: () => nexo.stop(c.key) }, icon('stop'), 'Stop'))));
}
setInterval(() => document.querySelectorAll('.chip.up').forEach(e => { e.textContent = clock2(Date.now() - e.dataset.since); }), 1000);

// Starts the current profile once per ticked account, one after another.
function pickAccounts() {
  if (!S.acct.list.length) return toast('Add an account first', 'err');
  const live = new Set(S.clients.map(c => c.name));
  const boxes = S.acct.list.map(a => ({ a, box: h('input', { type: 'checkbox' }) }));
  const close = showModal('Multi-launch', [
    h('p', { class: 'muted' }, 'Pick the accounts to start on this profile. Add more in the account box.'),
    ...boxes.map(({ a, box }) => h('label', { class: 'item' }, box, h('div', { class: 't' }, h('b', {}, a.name), h('small', {}, (a.offline ? 'offline' : 'Microsoft') + (live.has(a.name) ? ' - already running' : '')))))
  ], [{ label: 'Launch selected', run: () => {
    const ids = boxes.filter(x => x.box.checked).map(x => x.a.id);
    if (!ids.length) return toast('Tick at least one account', 'err');
    close(); launchMany(ids);
  } }]);
}

async function launchMany(ids) {
  const profile = cur().id;
  S.queue = ids.length;
  for (const id of ids) {
    if (!S.queue) break;   // cancelled
    if (!await start(profile, id)) break;
    S.queue = Math.max(0, S.queue - 1);
  }
  S.queue = 0; render();
}

// Banner: downscaled to a small JPEG and stored on the profile as a data URL.
function pickCover() {
  const input = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp' });
  input.onchange = async () => {
    const p = cur(), f = input.files[0]; if (!f) return;
    try {
      const img = await createImageBitmap(f), k = Math.min(1, 1280 / img.width);
      const c = document.createElement('canvas'); c.width = img.width * k; c.height = img.height * k;
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      p.cover = c.toDataURL('image/jpeg', 0.82);
      persist(); render();
    } catch { toast('Could not read that image', 'err'); }
  };
  input.click();
}

const ago = t => {
  const s = (t - Date.now()) / 1000, rtf = new Intl.RelativeTimeFormat(code, { numeric: 'auto' });
  const [unit, len] = [['day', 86400], ['hour', 3600], ['minute', 60]].find(([, n]) => -s >= n) || ['minute', 60];
  return rtf.format(Math.round(s / len), unit);
};

let since = 0, clock;
function sessionClock(on) {
  if (!on) { clearInterval(clock); since = 0; return; }
  if (since) return;
  since = Date.now();
  const tick = () => { $('#status').textContent = `${tr('Playing for')} ${dur(Date.now() - since)}`; };
  clock = setInterval(tick, 30000); tick();
}

const pingCache = new Map();
async function pingOne(s, dot, info, extra, force) {
  const hit = pingCache.get(s.address);
  let e = hit && Date.now() - hit.t < 30000 && !force ? hit : null;
  if (!e) {
    info.textContent = 'pinging...';
    // cache the promise so re-renders during a slow ping don't start more of them
    e = { t: Date.now(), p: nexo.ping(s.address) };
    pingCache.set(s.address, e);
    e.p.then(x => { e.r = x; }, () => pingCache.delete(s.address));
  }
  const r = await e.p;
  dot.className = 'dot ' + (r.online ? 'on' : 'no');
  info.textContent = r.online ? `${r.ms} ms - ${r.players ?? '?'}/${r.max ?? '?'} players - ${r.version || ''}` : 'offline';
  extra.replaceChildren();
  if (r.motd) extra.append(h('small', { class: 'motd' }, r.motd));
  if (r.icon && extra.parentNode?.parentNode) {
    const ph = extra.parentNode.parentNode.querySelector('.ph, img.sicon');
    if (ph) ph.replaceWith(h('img', { class: 'sicon', src: r.icon, alt: '' }));
  }
  const sp = extra.parentNode?.parentNode?.querySelector('.sp');
  if (sp) { sp.replaceChildren(); if (r.history?.length > 1) { sp.append(spark(r.history.map(x => x.ms), 90, 26)); sp.title = 'Ping history'; } }
}

function renderServers(force) {
  const p = cur(); const box = $('#slist'); box.replaceChildren();
  if (!p.servers.length) box.append(h('div', { class: 'empty' }, 'No servers yet - add one below'));
  const list = [...p.servers].sort((a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0));
  for (const s of list) {
    const dot = h('div', { class: 'dot' }), info = h('small', {}), extra = h('div', {});
    box.append(h('div', { class: 'item' }, h('div', { class: 'ph' }, icon('server', 18)),
      h('div', { class: 't' }, h('b', {}, s.name, s.as ? h('span', { class: 'chip sm' }, 'as ' + s.as) : ''), h('small', {}, s.address), info, extra),
      dot, h('div', { class: 'sp' }),
      h('button', { class: 'icon-btn star' + (s.fav ? ' on' : ''), title: s.fav ? 'Unfavourite' : 'Favourite', onclick: () => { s.fav = !s.fav; persist(); renderServers(); } }, icon('star')),
      h('button', { class: 'icon-btn', title: s.as ? `Joining as ${s.as}` : 'Join with a different offline name', onclick: () => askName(s) }, icon('user')),
      h('button', { class: 'icon-btn', title: 'Make a profile for this server (matches its version)', onclick: () => serverProfile(s) }, icon('copy')),
      h('button', { class: 'btn sm', onclick: () => { p.server = s.address; persist(); play(); } }, 'Join'),
      h('button', { class: 'icon-btn', title: 'Remove', onclick: () => { p.servers = p.servers.filter(x => x !== s); persist(); renderServers(); } }, icon('trash'))));
    pingOne(s, dot, info, extra, force === true);
  }
}

let friendHit = null;   // { t, p } - this pings servers, so not on every re-render
async function renderFriends(force) {
  const box = $('#friends'); if (!box) return;
  if (force || !friendHit || Date.now() - friendHit.t > 30000) friendHit = { t: Date.now(), p: nexo.friendStatus() };
  let list = []; try { list = await friendHit.p; } catch { /* offline */ }
  if (!Array.isArray(list)) list = [];
  box.replaceChildren();
  if (!list.length) return box.append(h('div', { class: 'empty' }, 'No friends yet'));
  for (const f of list.sort((a, b) => b.online - a.online)) {
    box.append(h('div', { class: 'item' }, h('div', { class: 'dot ' + (f.online ? 'on' : 'no') }),
      h('div', { class: 't' }, h('b', {}, f.name), h('small', {}, f.online ? `online on ${f.server}` : 'not seen online')),
      f.online ? h('button', { class: 'btn sm', onclick: () => { cur().server = f.server; persist(); play(); } }, 'Join') : '',
      h('button', { class: 'icon-btn', title: 'Remove', onclick: async () => { await nexo.removeFriend(f.name); renderFriends(true); } }, icon('trash'))));
  }
}
async function addFriend() {
  const i = $('#fname');
  try { await nexo.addFriend(i.value); i.value = ''; renderFriends(true); } catch (e) { toast(errMsg(e), 'err'); }
}

function askName(s) {
  const inp = h('input', { class: 'input', placeholder: 'Offline username (empty = use the selected account)', value: s.as || '', maxlength: 16 });
  const save = () => {
    const v = inp.value.trim();
    if (v && !/^\w{3,16}$/.test(v)) return toast('Username must be 3-16 letters, numbers or _', 'err');
    if (v) s.as = v; else delete s.as;
    persist(); document.querySelector('.overlay')?.remove(); renderServers(); toast(v ? `Will join ${s.name} as ${v}` : 'Using the selected account', 'ok');
  };
  inp.onkeydown = e => e.key === 'Enter' && save();
  showModal('Join ' + s.name + ' as', [h('p', { class: 'muted' }, 'Only for offline-mode servers. Skins are kept per name.'), inp], [{ label: 'Save', run: save }]);
  setTimeout(() => inp.focus(), 50);
}

async function serverProfile(s) {
  try {
    const base = cur(), r = pingCache.get(s.address)?.r;
    const m = (r?.version || '').match(/1\.\d+(?:\.\d+)?/);
    const mc = m && (S.versions || []).includes(m[0]) ? m[0] : base.mc;
    const p = { ...(await nexo.newProfile()), loader: base.loader, ramGB: base.ramGB, gc: base.gc, perfMods: base.perfMods, mc, name: s.name, server: s.address, servers: [{ ...s }] };
    S.profiles.push(p); S.cur = p.id; persist(); hooks.all();
    toast(mc !== base.mc ? `Profile created for Minecraft ${mc}` : `Profile created (${mc})${m ? '' : ' - set the version the server uses'}`, 'ok');
  } catch (e) { toast(errMsg(e), 'err'); }
}

function addServer() {
  const n = $('#sname').value.trim(), a = $('#saddr').value.trim();
  if (!a) return toast('Enter a server address', 'err');
  cur().servers.push({ name: n || a, address: a });
  persist(); $('#sname').value = $('#saddr').value = ''; renderServers();
}

async function start(profile, account) {
  let ok = true;
  S.launching = true; $('#crash').hidden = true; render();
  try { await nexo.launch(profile, account); }
  catch (e) { ok = false; toast(errMsg(e), 'err'); setBar('Error: ' + errMsg(e), 0); }
  S.launching = false;
  render();
  return ok;
}

export async function play() {
  if (S.launching) { S.queue = 0; setBar('Cancelling...', -1); return nexo.stop(); }
  if (S.queue) return;
  if (!S.acct.active) return toast('Add an account first', 'err');
  await start(cur().id);
}

export function setBar(label, pct) {
  $('#status').textContent = label;
  const bar = $('#bar');
  bar.classList.toggle('ind', pct < 0);
  bar.firstElementChild.style.width = pct < 0 ? '' : Math.round(pct * 100) + '%';
}

export function showCrash(on) { $('#crash').hidden = !on; }

export function bindEvents() {
  nexo.onProgress(({ label, pct }) => setBar(label, pct));
  nexo.onHint(({ title, fix }) => toast(`${title}: ${fix}`, 'err'));
  nexo.onStartup(({ ms }) => { toast(`Reached the main menu in ${(ms / 1000).toFixed(1)} s`, 'ok'); });
  nexo.onState(async ({ running, count, clients, id, crashed, minimize }) => {
    S.running = running; S.count = count; S.clients = clients || [];
    document.body.classList.toggle('gaming', !!running);
    if (running && minimize && S.queue <= 1) nexo.minimize();
    if (!running) {
      nexo.restore();
      setBar(crashed ? 'Game crashed' : 'Ready', 0);
    }
    if (crashed) { showCrash(true); crashHelp(id); }
    if (id) S.stats = await nexo.getStats();
    render();
    sessionClock(running);
  });
}

function renderHistory() {
  const p = cur(); const box = $('#hist'); if (!box) return;
  const hist = (S.stats[p.id]?.history || []).slice(-14);
  box.replaceChildren();
  if (!hist.length) { box.append(h('div', { class: 'empty' }, 'No sessions yet - play once to start recording')); return; }
  const starts = hist.map(x => x.startMs).filter(Boolean), fps = hist.map(x => x.fps).filter(Boolean);
  const avg = a => a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null;
  const bars = (vals, fmt, max) => h('div', { class: 'bars' }, vals.map(v => {
    const i = h('i', { title: v == null ? '-' : fmt(v) }); i.style.height = v == null ? '3px' : Math.max(6, v / max * 100) + '%'; if (v == null) i.style.opacity = .25; return i;
  }));
  const input = h('input', { class: 'input sm', type: 'number', min: 1, max: 5000, placeholder: 'Avg FPS', style: 'width:110px' });
  box.append(
    h('div', { class: 'kv' },
      h('div', {}, h('small', {}, 'Avg startup'), h('b', {}, starts.length ? (avg(starts) / 1000).toFixed(1) + ' s' : '-')),
      h('div', {}, h('small', {}, 'Fastest'), h('b', {}, starts.length ? (Math.min(...starts) / 1000).toFixed(1) + ' s' : '-')),
      h('div', {}, h('small', {}, 'Avg FPS (logged)'), h('b', {}, fps.length ? avg(fps) : '-')),
      h('div', {}, h('small', {}, 'Sessions'), h('b', {}, S.stats[p.id].history.length))),
    h('div', { class: 'grid2' },
      h('div', {}, h('small', { class: 'muted' }, 'Startup time (click to main menu)'), bars(hist.map(x => x.startMs), v => (v / 1000).toFixed(1) + ' s', Math.max(...starts, 1))),
      h('div', {}, h('small', { class: 'muted' }, 'FPS you logged'), bars(hist.map(x => x.fps), v => v + ' FPS', Math.max(...fps, 1)))),
    h('div', { class: 'row' }, input,
      h('button', { class: 'btn ghost sm', onclick: async () => {
        try { S.stats = await nexo.logFps(p.id, input.value); input.value = ''; renderHistory(); toast('FPS saved for your last session', 'ok'); }
        catch (e) { toast(errMsg(e), 'err'); }
      } }, icon('gauge'), 'Log FPS for last session'),
      h('small', { class: 'muted' }, 'Minecraft cannot report FPS to a launcher - press F3 in game, note the average, enter it here. Shader FPS estimates use it.')));
}

async function crashHelp(id) {
  const p = S.profiles.find(x => x.id === id) || cur();
  try {
    const r = await nexo.analyzeCrash(p.id);
    const fixBtn = f => {
      const b = h('button', { class: 'btn sm', onclick: async () => {
        b.disabled = true;
        try {
          const res = await nexo.applyFix(p.id, f.action);
          if (res.profile) { const i = S.profiles.findIndex(x => x.id === p.id); S.profiles[i] = res.profile; hooks.all(); }
          b.textContent = 'Done'; toast(res.message, 'ok');
        } catch (e) { b.disabled = false; toast(errMsg(e), 'err'); }
      } }, icon('wand-sparkles'), f.label);
      return b;
    };
    const body = r.findings.length
      ? r.findings.map(f => h('div', { class: 'item' }, h('div', { class: 'dot no' }),
        h('div', { class: 't' }, h('b', {}, f.title), h('small', { style: 'white-space:normal' }, f.fix)), f.action ? fixBtn(f) : null))
      : [h('p', { class: 'muted' }, 'No known cause found. Read the report below or copy it when asking for help.')];
    if (r.excerpt) body.push(h('small', { class: 'muted', style: 'word-break:break-all' }, r.excerpt));
    if (r.text) body.push(h('div', { class: 'card-head' }, h('b', {}, r.name || 'Report'),
      h('button', { class: 'btn ghost sm', onclick: () => navigator.clipboard.writeText(r.text).then(() => toast('Report copied', 'ok')) }, icon('copy'), 'Copy report')), h('pre', { class: 'rep' }, r.text));
    showModal('Crash report', body, [{ label: 'Open file', run: () => nexo.openCrash(p.id) }], 'wide');
  } catch (e) { toast(errMsg(e), 'err'); }
}
