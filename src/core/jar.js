const AdmZip = require('adm-zip');

// 'fabric' | 'quilt' | 'forge' | 'neoforge' (only neoforge.mods.toml: will not load on Forge) | 'unknown'
function jarKind(file, prefer) {
  try {
    const names = new AdmZip(file).getEntries().map(e => e.entryName);
    const found = [];
    if (names.includes('fabric.mod.json')) found.push('fabric');
    if (names.includes('quilt.mod.json')) found.push('quilt');
    if (names.some(n => n === 'META-INF/mods.toml' || n === 'mcmod.info')) found.push('forge');
    if (names.includes('META-INF/neoforge.mods.toml')) found.push('neoforge');
    if (prefer && found.includes(prefer)) return prefer;
    if (prefer === 'quilt' && found.includes('fabric')) return 'fabric';
    if (found.length) return found[0];
  } catch { /* unreadable jar */ }
  return 'unknown';
}

function modId(file) {
  try {
    const e = new AdmZip(file).getEntry('fabric.mod.json');
    return e ? JSON.parse(e.getData().toString('utf8')).id : null;
  } catch { return null; }
}

function compatible(kind, loader) {
  if (kind === 'unknown') return true;
  if (loader === 'fabric') return kind === 'fabric';
  if (loader === 'quilt') return kind === 'quilt' || kind === 'fabric';
  if (loader === 'forge') return kind === 'forge';
  return false;
}

const fs = require('fs');
const path = require('path');
const cache = new Map();
const MAXICON = 300 * 1024;
const norm = n => String(n || '').replace(/^\/+/, '');

function iconFromZip(file) {
  const z = new AdmZip(file);
  const get = n => { const e = n && z.getEntry(norm(n)); return e && !e.isDirectory && e.header.size <= MAXICON ? e.getData() : null; };
  const pick = v => typeof v === 'string' ? v : v && typeof v === 'object' ? v[Object.keys(v).map(Number).sort((a, b) => b - a)[0]] : null;
  let buf = null;
  try { const e = z.getEntry('fabric.mod.json'); if (e) buf = get(pick(JSON.parse(e.getData().toString('utf8').replace(/^\uFEFF/, '')).icon)); } catch {}
  try { const e = z.getEntry('quilt.mod.json'); if (!buf && e) buf = get(pick(JSON.parse(e.getData().toString('utf8')).quilt_loader?.metadata?.icon)); } catch {}
  for (const t of ['META-INF/mods.toml', 'META-INF/neoforge.mods.toml']) {
    const e = !buf && z.getEntry(t);
    const m = e && e.getData().toString('utf8').match(/logoFile\s*=\s*["']([^"']+)["']/);
    if (m) buf = get(m[1]);
  }
  return buf || get('pack.png') || get('icon.png') || get('logo.png');
}

// data: URL of the mod / pack icon, or null. Works for .jar/.zip files and unpacked pack folders.
function iconOf(file) {
  try {
    const st = fs.statSync(file);
    const key = file + '|' + st.mtimeMs + '|' + st.size;
    if (cache.has(key)) return cache.get(key);
    let buf = null;
    if (st.isDirectory()) { const f = path.join(file, 'pack.png'); if (fs.existsSync(f) && fs.statSync(f).size <= MAXICON) buf = fs.readFileSync(f); }
    else buf = iconFromZip(file);
    const out = buf ? 'data:image/png;base64,' + buf.toString('base64') : null;
    if (cache.size > 400) cache.clear();   // stale entries (old mtimes) would otherwise pile up forever
    cache.set(key, out);
    return out;
  } catch { return null; }
}

const ids = v => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.keys(v) : []).map(x => typeof x === 'string' ? x : x && (x.id || x.modId)).filter(Boolean);

// { kind, id, version, depends:[id], breaks:[id], provides:[id] } (best effort, never throws)
function modInfo(file) {
  const out = { kind: 'unknown', id: null, version: null, depends: [], breaks: [], provides: [] };
  try {
    const z = new AdmZip(file);
    const json = n => { const e = z.getEntry(n); return e ? JSON.parse(e.getData().toString('utf8').replace(/^\uFEFF/, '')) : null; };
    const f = json('fabric.mod.json');
    if (f) return { kind: 'fabric', id: f.id || null, version: f.version != null ? String(f.version) : null, depends: ids(f.depends), breaks: ids(f.breaks), provides: ids(f.provides) };
    const q = json('quilt.mod.json');
    if (q) { const l = q.quilt_loader || {}; return { kind: 'quilt', id: l.id || null, version: l.version != null ? String(l.version) : null, depends: ids(l.depends), breaks: ids(l.breaks), provides: ids(l.provides) }; }
    const t = ['META-INF/mods.toml', 'META-INF/neoforge.mods.toml'].map(n => z.getEntry(n)).find(Boolean);
    if (t) {
      const txt = t.getData().toString('utf8');
      const mid = (txt.match(/modId\s*=\s*["']([^"']+)["']/) || [])[1] || null;
      const ver = (txt.match(/^\s*version\s*=\s*["']([^"']+)["']/m) || [])[1] || null;
      return { ...out, kind: 'forge', id: mid, version: ver && ver.startsWith('${') ? null : ver };
    }
    const mi = json('mcmod.info');
    if (mi) { const m = (Array.isArray(mi) ? mi : mi.modList || [])[0] || {}; return { ...out, kind: 'forge', id: m.modid || null, version: m.version || null }; }
  } catch { /* unreadable */ }
  return out;
}

module.exports = { jarKind, modId, compatible, iconOf, modInfo };
