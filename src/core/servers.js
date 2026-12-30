const net = require('net');
const dns = require('dns').promises;
const { file } = require('./paths');
const { readJSON, writeJSON } = require('./util');

const vi = n => { const b = []; do { let x = n & 0x7f; n >>>= 7; if (n) x |= 0x80; b.push(x); } while (n); return Buffer.from(b); };
const pkt = b => Buffer.concat([vi(b.length), b]);
const rv = (b, o = 0) => {
  let n = 0, s = 0, c;
  do { if (o >= b.length) return null; c = b[o++]; n |= (c & 0x7f) << s; s += 7; } while (c & 0x80);
  return [n, o];
};

// Chat component or plain string -> plain text (colour codes removed).
function motdText(d) {
  const walk = c => typeof c === 'string' ? c : c ? String(c.text || '') + (c.extra || []).map(walk).join('') : '';
  return walk(d).replace(/\u00a7./g, '').replace(/\s+/g, ' ').trim().slice(0, 200);
}

function rawPing(host, port, label) {
  return new Promise(resolve => {
    let buf = Buffer.alloc(0), t0 = 0, done = false;
    const s = net.connect({ host, port });
    const fin = v => { if (!done) { done = true; s.destroy(); resolve(v); } };
    s.setTimeout(4000, () => fin({ online: false }));
    s.on('error', () => fin({ online: false }));
    s.on('connect', () => {
      const hb = Buffer.from(label), pb = Buffer.alloc(2);
      pb.writeUInt16BE(port);
      s.write(pkt(Buffer.concat([vi(0), vi(767), vi(hb.length), hb, pb, vi(1)])));
      s.write(pkt(vi(0)));
      t0 = Date.now();
    });
    s.on('data', d => {
      buf = Buffer.concat([buf, d]);
      if (buf.length > 2 ** 20) return fin({ online: false });   // a status reply is a few KB; refuse anything absurd
      const a = rv(buf);
      if (!a || buf.length < a[1] + a[0]) return;
      try {
        const ms = Date.now() - t0;
        const b = rv(buf, a[1]), c = rv(buf, b[1]);
        const j = JSON.parse(buf.subarray(c[1], c[1] + c[0]).toString());
        fin({ online: true, ms, players: j.players?.online, max: j.players?.max, sample: (j.players?.sample || []).map(x => String(x.name || '')).filter(Boolean).slice(0, 50), version: j.version?.name, motd: motdText(j.description), icon: typeof j.favicon === 'string' && j.favicon.startsWith('data:image/png') ? j.favicon : '' });
      } catch { fin({ online: false }); }
    });
  });
}

// Minecraft Server List Ping, with SRV record lookup like the real client.
async function pingServer(addr) {
  const parts = String(addr).trim().split(':');
  if (parts.length > 2 || !parts[0]) return { online: false };
  const [label, ps] = parts;
  let host = label, port = ps === undefined || ps === '' ? 0 : +ps;
  if (!Number.isInteger(port) || port < 0 || port > 65535) return { online: false };
  if (!port) {
    try {
      const srv = await dns.resolveSrv(`_minecraft._tcp.${label}`);
      if (srv[0]) { host = srv[0].name; port = srv[0].port; }
    } catch { /* no SRV record */ }
  }
  const r = await rawPing(host, port || 25565, label);
  return { ...r, history: record(addr, r) };
}

// Ping history per address (kept on disk, last 40 samples, at most one per 20 s).
const KEEP_MS = 7 * 24 * 3600 * 1000;
function record(addr, r) {
  const f = file('serverhist.json');
  const all = readJSON(f, {});
  const h = (all[addr] || []).filter(x => Date.now() - x.t < KEEP_MS);
  const last = h[h.length - 1];
  if (!last || Date.now() - last.t > 20000) {
    h.push({ t: Date.now(), on: !!r.online, ms: r.online ? r.ms : null, players: r.online ? r.players ?? null : null, max: r.online ? r.max ?? null : null });
    all[addr] = h.slice(-2100);
    writeJSON(f, all);
  }
  return (all[addr] || h).slice(-40);
}

// Samples + summary for the status page: { samples: [{t, on, p, ms}], summary }.
function serverHistory(addr, hours = 24) {
  const since = Date.now() - Math.max(1, Math.min(168, +hours || 24)) * 3600 * 1000;
  const raw = (readJSON(file('serverhist.json'), {})[String(addr)] || []).filter(x => x.t >= since);
  const samples = raw.map(x => ({ t: x.t, on: x.on ?? x.ms != null, p: x.players ?? null, ms: x.ms ?? null }));
  const up = samples.filter(s => s.on), pl = up.filter(s => s.p != null);
  const peak = pl.reduce((a, s) => (!a || s.p > a.p ? s : a), null);
  const maxes = raw.map(x => x.max).filter(Number.isFinite);
  return {
    samples,
    summary: {
      count: samples.length, uptime: samples.length ? up.length / samples.length : null,
      peakPlayers: peak ? peak.p : null, peakAt: peak ? peak.t : null,
      avgPlayers: pl.length ? pl.reduce((a, s) => a + s.p, 0) / pl.length : null,
      avgPing: up.length ? up.reduce((a, s) => a + (s.ms || 0), 0) / up.length : null,
      max: maxes.length ? maxes[maxes.length - 1] : null
    }
  };
}
const monitoredServers = () => Object.keys(readJSON(file('serverhist.json'), {}));

// Pings every server saved in any profile so the status charts fill up on their own.
async function monitorServers() {
  if (!require('./settings').getSettings().serverMonitor) return 0;
  const addrs = [...new Set(require('./profiles').loadProfiles().flatMap(p => [...(p.servers || []).map(s => s.address), p.server]).filter(Boolean))].slice(0, 20);
  await Promise.all(addrs.map(a => pingServer(a).catch(() => null)));
  return addrs.length;
}

// ---- servers.dat (the in-game server list) ----
const nbt = require('./nbt');
const fs = require('fs');
const path = require('path');
const { instDir } = require('./paths');
const datF = pid => path.join(instDir(pid), 'servers.dat');
const readDat = pid => { try { return nbt.parse(fs.readFileSync(datF(pid))); } catch { return { name: '', root: new Map() }; } };

function listServerDat(pid) {
  const l = nbt.get(readDat(pid).root, 'servers');
  return (l?.items || []).filter(m => m instanceof Map).map(m => ({ name: nbt.get(m, 'name') || '', address: nbt.get(m, 'ip') || '' }));
}

// Rewrites the list in the given order. Entries are matched by address so icons and other per-server fields survive.
function writeServerDat(pid, rows) {
  const clean = (rows || []).map(r => ({ name: String(r.name || '').trim().slice(0, 64), address: String(r.address || '').trim() }));
  for (const r of clean) if (!r.address || r.address.length > 255 || !/^[\w.\-:[\]]+$/.test(r.address)) throw new Error('Every server needs a valid address');
  const dat = readDat(pid);
  const old = new Map(((nbt.get(dat.root, 'servers') || {}).items || []).filter(m => m instanceof Map).map(m => [nbt.get(m, 'ip'), m]));
  const items = clean.map(r => {
    const m = new Map(old.get(r.address) || []);
    m.set('name', { type: nbt.T.STRING, value: r.name || r.address });
    m.set('ip', { type: nbt.T.STRING, value: r.address });
    return m;
  });
  dat.root.set('servers', { type: nbt.T.LIST, value: { type: nbt.T.COMPOUND, items } });
  fs.mkdirSync(instDir(pid), { recursive: true });
  const f = datF(pid), tmp = f + '.tmp';
  if (fs.existsSync(f)) fs.copyFileSync(f, f + '_old');
  fs.writeFileSync(tmp, nbt.write({ name: dat.name || '', root: dat.root }));
  fs.renameSync(tmp, f);
  return listServerDat(pid);
}

module.exports = { pingServer, serverHistory, monitoredServers, monitorServers, listServerDat, writeServerDat };
