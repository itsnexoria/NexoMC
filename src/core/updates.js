// Per-mod update checker (Modrinth hash lookup).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { instDir } = require('./paths');
const { getProfile } = require('./profiles');
const { isPinned } = require('./modmeta');
const { UA, enc, readJSON, writeJSON, getJSON, download } = require('./util');

const API = 'https://api.modrinth.com/v2';
const latestCache = new Map();
const sha = (f, alg) => new Promise((res, rej) => {
  const h = crypto.createHash(alg);
  fs.createReadStream(f).on('data', d => h.update(d)).on('error', rej).on('end', () => res(h.digest('hex')));
});

async function post(url, body) {
  const r = await fetch(API + url, { method: 'POST', headers: { ...UA, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(25000) });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
}

function modLoaders(p) { return p.loader === 'quilt' ? ['quilt', 'fabric'] : [p.loader]; }

async function checkUpdates(pid) {
  const p = getProfile(pid);
  const dir = path.join(instDir(pid), 'mods');
  let files = [];
  try { files = fs.readdirSync(dir).filter(f => { try { return (f.endsWith('.jar') || f.endsWith('.jar.disabled')) && fs.statSync(path.join(dir, f)).isFile(); } catch { return false; } }); } catch { /* no mods */ }
  if (!files.length) return { items: [], unknown: [] };
  const sums = await Promise.all(files.map(f => sha(path.join(dir, f), 'sha1').catch(() => null)));
  const byHash = new Map();
  files.forEach((f, i) => { if (sums[i]) byHash.set(sums[i], f); });
  if (!byHash.size) return { items: [], unknown: [] };
  const hashes = [...byHash.keys()];

  const [cur, latest] = await Promise.all([
    post('/version_files', { hashes, algorithm: 'sha1' }),
    post('/version_files/update', { hashes, algorithm: 'sha1', loaders: modLoaders(p), game_versions: [p.mc], version_types: ['release'] }).catch(() => post('/version_files/update', { hashes, algorithm: 'sha1', loaders: modLoaders(p), game_versions: [p.mc] }))
  ]);
  const ids = [...new Set(Object.values(cur).map(v => v.project_id))];
  const titles = {};
  if (ids.length) {
    try { for (const pr of await getJSON(`${API}/projects?ids=${enc(JSON.stringify(ids))}`)) titles[pr.id] = pr.title; } catch { /* titles are optional */ }
  }
  const items = [], unknown = [];
  for (const [h, f] of byHash) {
    const c = cur[h], l = latest[h];
    if (!c) { unknown.push(f); continue; }
    const outdated = !!l && l.id !== c.id && new Date(l.date_published) > new Date(c.date_published);
    if (outdated) latestCache.set(`${pid}|${f}`, l);
    items.push({ file: f, project_id: c.project_id, title: titles[c.project_id] || c.project_id, current: c.version_number, latest: l?.version_number || c.version_number, outdated, changelog: outdated ? String(l.changelog || '').slice(0, 4000) : '' });
  }
  return { items, unknown };
}

async function updateMod(pid, file, log = () => {}, snap = true) {
  const f = path.basename(file);
  if (isPinned(pid, f)) throw new Error(`${f} is pinned - unpin it first to update`);
  let l = latestCache.get(`${pid}|${f}`);
  if (!l) { await checkUpdates(pid); l = latestCache.get(`${pid}|${f}`); }
  if (!l) return { updated: false };
  if (snap) { try { const s = require('./backups').snapshotMods(pid); if (s) log(`mods snapshot saved: ${s}`); } catch (e) { log('snapshot: ' + e.message); } }
  const dir = path.join(instDir(pid), 'mods');
  const wasOff = f.endsWith('.disabled');
  const fl = (l.files || []).find(x => x.primary) || (l.files || [])[0];
  if (!fl) return { updated: false };
  const name = path.basename(String(fl.filename));
  if (!name || /^\.+$/.test(name) || !/\.jar$/i.test(name)) throw new Error('Unsafe file name from Modrinth');
  const out = path.join(dir, name + (wasOff ? '.disabled' : ''));
  try { await download(fl.url, out, undefined, fl.hashes?.sha512 ? { alg: 'sha512', hex: fl.hashes.sha512 } : undefined); }
  catch (e) { throw new Error(/corrupted/.test(e.message) ? `Download of ${name} was corrupted, try again` : e.message); }
  if (out !== path.join(dir, f)) fs.rmSync(path.join(dir, f), { force: true });
  const mf = path.join(instDir(pid), 'nexo-manifest.json');
  const man = readJSON(mf, {});
  man[l.project_id] = { file: name, type: 'mod' };
  writeJSON(mf, man);
  latestCache.delete(`${pid}|${f}`);
  log(`updated ${f} -> ${name}`);
  return { updated: true, file: name };
}

async function updateOutdated(pid, log = () => {}) {
  const r = await checkUpdates(pid);
  let n = 0;
  const todo = r.items.filter(x => x.outdated && !isPinned(pid, x.file));
  if (todo.length) { try { const s = require('./backups').snapshotMods(pid); if (s) log(`mods snapshot saved: ${s}`); } catch (e) { log('snapshot: ' + e.message); } }
  for (const i of todo) {
    try { if ((await updateMod(pid, i.file, log, false)).updated) n++; } catch (e) { log(`update ${i.file}: ${e.message}`); }
  }
  return n;
}

module.exports = { checkUpdates, updateMod, updateOutdated };
