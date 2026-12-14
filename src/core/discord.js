// Minimal Discord Rich Presence client (local IPC, no dependency). Needs a Discord application ID from the user.
const net = require('net');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { getSettings } = require('./settings');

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
  const drop = () => { sock = null; ready = false; };
  s.on('close', drop); s.on('error', drop);
  s.write(frame(0, { v: 1, client_id: discordId }));
}

function flush() {
  if (!sock || !ready) return;
  const activity = wanted ? { ...wanted, timestamps: { start: Math.floor(startedAt / 1000) }, assets: { large_image: 'logo', large_text: 'NexoMC' } } : undefined;
  sock.write(frame(1, { cmd: 'SET_ACTIVITY', args: { pid: process.pid, activity }, nonce: crypto.randomUUID() }));
}

// state: 'menu' | 'launching' | 'playing' | 'off'
function setPresence(state, profile) {
  if (state === 'off') wanted = null;
  else {
    if (state === 'launching' || state === 'playing') startedAt = state === 'playing' ? Date.now() : startedAt;
    if (state === 'menu') startedAt = Date.now();
    const p = profile ? `${profile.name} - ${profile.loader} ${profile.mc}` : '';
    wanted = state === 'playing' ? { details: 'Playing Minecraft', state: p }
      : state === 'launching' ? { details: 'Launching Minecraft', state: p } : { details: 'In the launcher', state: 'NexoMC' };
  }
  connect().then(flush).catch(() => {});
  flush();
}

function stopPresence() { try { sock && sock.destroy(); } catch { /* ignore */ } sock = null; ready = false; wanted = null; }

module.exports = { setPresence, stopPresence };
