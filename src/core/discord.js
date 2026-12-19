// Minimal Discord Rich Presence client (local IPC, no dependency). Needs a Discord application ID from the user.
const net = require('net');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const fs = require('fs');
const { getSettings } = require('./settings');
const { instDir } = require('./paths');
const { getJSON } = require('./util');

let sock = null, ready = false, wanted = null, connecting = false, buf = Buffer.alloc(0);
let startedAt = Date.now();

const frame = (op, obj) => {
  const d = Buffer.from(JSON.stringify(obj));
  const h = Buffer.alloc(8); h.writeInt32LE(op, 0); h.writeInt32LE(d.length, 4);
  return Buffer.concat([h, d]);
};
// Discord's socket lives in different places for native, Snap and Flatpak installs.
const pipePaths = n => {
  if (process.platform === 'win32') return [`\\\\?\\pipe\\discord-ipc-${n}`];
  const base = process.env.XDG_RUNTIME_DIR || process.env.TMPDIR || process.env.TMP || os.tmpdir() || '/tmp';
  const f = `discord-ipc-${n}`;
  return [path.join(base, f), path.join(base, 'snap.discord', f), path.join(base, 'app/com.discordapp.Discord', f), path.join(base, 'app/com.discordapp.DiscordCanary', f)];
};

function tryConnect(id, n = 0, k = 0) {
  return new Promise(resolve => {
    if (n > 9) return resolve(null);
    const list = pipePaths(n);
    if (k >= list.length) return resolve(tryConnect(id, n + 1, 0));
    const s = net.connect(list[k]);
    s.once('error', () => resolve(tryConnect(id, n, k + 1)));
    s.once('connect', () => { s.removeAllListeners('error'); resolve(s); });
  });
}

async function connect() {
  const { discordRpc, discordId } = getSettings();
  if (!discordRpc || !/^\d{15,22}$/.test(discordId || '') || sock || connecting) return;
  connecting = true;
  const s = await tryConnect(discordId);
  connecting = false;
  if (!s) return;
  sock = s; ready = false; buf = Buffer.alloc(0);
  s.on('data', d => {
    buf = Buffer.concat([buf, d]);
    while (buf.length >= 8) {
      const len = buf.readInt32LE(4);
      if (buf.length < 8 + len) break;
      let msg = null; try { msg = JSON.parse(buf.subarray(8, 8 + len).toString()); } catch { /* ignore */ }
      buf = buf.subarray(8 + len);
      if (msg && msg.evt === 'READY') { ready = true; flush(); }
    }
  });
  const drop = () => { if (sock === s) { sock = null; ready = false; } };
  s.on('close', drop); s.on('error', drop);
  s.write(frame(0, { v: 1, client_id: discordId }));
  const hs = setTimeout(() => { if (!ready) { try { s.destroy(); } catch { /* ignore */ } } }, 10000); if (hs.unref) hs.unref();
}


const REPO = 'https://github.com/itsnexoria/NexoMC';
const cap = (str, n = 128) => { str = String(str); return str.length > n ? str.slice(0, n - 1) + '\u2026' : str; };
const LOADER = { fabric: 'Fabric', quilt: 'Quilt', forge: 'Forge', vanilla: 'Vanilla' };

// ctx: { phase, profile, user, host, singleplayer, modCount, online, max }
function buildActivity(ctx, st = {}) {
  const p = ctx.profile;
  const ver = p ? `${LOADER[p.loader] || p.loader} ${p.mc}` : '';
  const mods = ctx.modCount > 0 ? ` \u00b7 ${ctx.modCount} mods` : '';
  const showSrv = st.discordShowServer !== false;
  let details, state;
  if (ctx.phase === 'launching') { details = 'Launching Minecraft'; state = p ? `${p.name} \u00b7 ${ver}` : ''; }
  else if (ctx.phase === 'playing') {
    if (ctx.host) {
      details = showSrv ? `Playing on ${ctx.host}` : 'Playing on a multiplayer server';
      state = showSrv && ctx.online != null ? `${ctx.online.toLocaleString('en-US')}${ctx.max ? '/' + ctx.max.toLocaleString('en-US') : ''} online \u00b7 ${ver}${mods}` : `${ver}${mods}`;
    } else if (ctx.singleplayer) { details = 'Playing singleplayer'; state = `${ver}${mods}`; }
    else { details = 'In the Minecraft menu'; state = `${ver}${mods}`; }
  } else { details = 'In the launcher'; state = 'Managing profiles with NexoMC'; }
  const a = { details: cap(details), state: cap(state || 'NexoMC') };
  const lookup = showSrv && ctx.host && st.discordLookup !== false && /^[a-z0-9.-]{1,253}$/i.test(ctx.host);
  a.assets = {
    large_image: lookup ? `https://api.mcsrvstat.us/icon/${ctx.host}` : 'logo',
    large_text: cap(ctx.host && showSrv ? ctx.host : 'NexoMC')
  };
  if (ctx.phase === 'playing' && ctx.user && st.discordShowName !== false && /^\w{1,16}$/.test(ctx.user)) {
    a.assets.small_image = `https://mc-heads.net/avatar/${ctx.user}/64`;
    a.assets.small_text = cap(ctx.user);
  } else if (a.assets.large_image !== 'logo') { a.assets.small_image = 'logo'; a.assets.small_text = 'NexoMC'; }
  if (st.discordButtons !== false) a.buttons = [{ label: 'Get NexoMC', url: REPO }];
  return a;
}

let ctx = { phase: 'menu', profile: null, user: '', host: '', singleplayer: false, modCount: 0, online: null, max: null };
let timer = null;

function flush() {
  if (!sock || !ready) return;
  let activity;
  if (wanted) { activity = { ...buildActivity(ctx, getSettings()), timestamps: { start: Math.floor(startedAt / 1000) } }; }
  sock.write(frame(1, { cmd: 'SET_ACTIVITY', args: { pid: process.pid, activity }, nonce: crypto.randomUUID() }));
}
// Discord may start after the launcher, or restart mid-session: keep trying to (re)connect while presence is wanted.
const retry = setInterval(() => { if (wanted && !sock && !connecting) connect().then(flush).catch(() => {}); }, 20000);
if (retry.unref) retry.unref();
const push = () => { connect().then(flush).catch(() => {}); flush(); };

function countMods(pid) {
  try { return fs.readdirSync(require('path').join(instDir(pid), 'mods')).filter(f => /\.jar$/i.test(f)).length; } catch { return 0; }
}

async function pollServer() {
  const host = ctx.host;
  if (!host || !/^[a-z0-9.-]{1,253}$/i.test(host) || getSettings().discordLookup === false) return;
  try {
    const j = await getJSON(`https://api.mcsrvstat.us/3/${host}`, 60000);
    if (ctx.host !== host) return;
    if (j && j.players) { ctx.online = +j.players.online; ctx.max = +j.players.max || null; push(); }
  } catch { /* offline or rate limited: keep what we have */ }
}
function watchServer() {
  clearInterval(timer); timer = null;
  ctx.online = null; ctx.max = null;
  if (!ctx.host) return;
  pollServer();
  timer = setInterval(pollServer, 60000); if (timer.unref) timer.unref();
}

// Feed game log lines in: detects joining/leaving a server or a singleplayer world.
function noteGameLine(line) {
  if (!wanted || ctx.phase !== 'playing') return;
  const m = /Connecting to ([^,\s]+), (\d+)/.exec(line);
  let changed = false;
  if (m) {
    const host = m[2] === '25565' ? m[1] : `${m[1]}:${m[2]}`;
    if (host !== ctx.host) { ctx.host = host; ctx.singleplayer = false; watchServer(); changed = true; }
  } else if (/Starting integrated minecraft server/i.test(line)) {
    ctx.host = ''; ctx.singleplayer = true; watchServer(); changed = true;
  } else if (/Stopping server|Disconnected from|Lost connection|Saving worlds/i.test(line) && (ctx.host || ctx.singleplayer)) {
    ctx.host = ''; ctx.singleplayer = false; watchServer(); changed = true;
  }
  if (changed) push();
}

// state: 'menu' | 'launching' | 'playing' | 'off'; extra: { user }
function setPresence(state, profile, extra = {}) {
  if (state === 'off') { wanted = null; clearInterval(timer); }
  else {
    if (state === 'playing' || state === 'menu') startedAt = Date.now();
    const prevHost = ctx.host;
    ctx = { phase: state, profile: profile || null, user: extra.user || ctx.user || '', host: '', singleplayer: false, modCount: profile ? countMods(profile.id) : 0, online: null, max: null };
    // a profile with a quick-join server starts connected to it
    if (state === 'playing' && profile && profile.server) ctx.host = String(profile.server).replace(/:25565$/, '');
    wanted = true;
    if (ctx.host !== prevHost || state === 'playing') watchServer(); else clearInterval(timer);
  }
  push();
}

function stopPresence() { try { sock && sock.destroy(); } catch { /* ignore */ } sock = null; ready = false; wanted = null; clearInterval(timer); }

module.exports = { setPresence, stopPresence, noteGameLine, buildActivity };
