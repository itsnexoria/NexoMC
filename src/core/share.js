// Share codes: a profile's settings + the Modrinth mods NexoMC installed, as one short text ("nexo1:...") to paste to a friend.
const zlib = require('zlib');
const { instDir } = require('./paths');
const { getProfile, importProfile, safeJvmArgs } = require('./profiles');
const { readJSON } = require('./util');
const path = require('path');

const PREFIX = 'nexo1:';
const LOADERS = ['vanilla', 'fabric', 'quilt', 'forge'];
const ID = /^[\w-]{1,40}$/;
const VER = /^[\w.+-]{1,64}$/;
const addr = s => typeof s === 'string' && s.length <= 255 && /^[\w.\-:[\]]+$/.test(s);

function shareCode(pid) {
  const p = getProfile(pid);
  const man = readJSON(path.join(instDir(pid), 'nexo-manifest.json'), {});
  const mods = Object.entries(man).filter(([, v]) => v.type === 'mod').map(([k]) => k).filter(k => ID.test(k)).slice(0, 300);
  const data = {
    n: p.name, mc: p.mc, l: p.loader, lv: p.loaderVersion || '', r: p.ramGB, j: p.jvmArgs || '', jp: p.jvmPreset || 'auto', gc: p.gc || 'g1',
    pm: !!p.perfMods, s: (p.servers || []).slice(0, 30).map(s => [s.name, s.address]), m: mods
  };
  const code = PREFIX + zlib.deflateSync(Buffer.from(JSON.stringify(data))).toString('base64url');
  return { code, mods: mods.length };
}

// -> { profile, mods: [projectId] }; throws on anything unexpected. Every field is validated, nothing is copied blindly.
function parseShareCode(code) {
  const s = String(code || '').trim().replace(/\s+/g, '');
  if (!s.startsWith(PREFIX)) throw new Error('That is not a NexoMC share code');
  let d;
  try { d = JSON.parse(zlib.inflateSync(Buffer.from(s.slice(PREFIX.length), 'base64url'), { maxOutputLength: 200000 }).toString('utf8')); }
  catch { throw new Error('The share code is damaged or incomplete'); }
  if (!d || typeof d !== 'object') throw new Error('The share code is damaged');
  if (!VER.test(String(d.mc))) throw new Error('Invalid Minecraft version in code');
  if (!LOADERS.includes(d.l)) throw new Error('Unknown loader in code');
  const p = importProfile({
    name: String(d.n || 'Shared profile').replace(/[\r\n]/g, ' ').slice(0, 60), mc: d.mc, loader: d.l,
    loaderVersion: VER.test(String(d.lv || 'x')) && d.lv ? d.lv : '',
    ramGB: Math.max(1, Math.min(64, +d.r || 4)),
    jvmArgs: safeJvmArgs(d.j),
    jvmPreset: /^[a-z0-9]{1,16}$/.test(String(d.jp)) ? d.jp : 'auto', gc: d.gc === 'zgc' ? 'zgc' : 'g1', perfMods: !!d.pm,
    servers: (Array.isArray(d.s) ? d.s : []).filter(x => Array.isArray(x) && addr(x[1])).slice(0, 30).map(x => ({ name: String(x[0] || x[1]).slice(0, 64), address: x[1] }))
  });
  const mods = (Array.isArray(d.m) ? d.m : []).filter(x => typeof x === 'string' && ID.test(x)).slice(0, 300);
  return { profile: p, mods };
}

module.exports = { shareCode, parseShareCode };
