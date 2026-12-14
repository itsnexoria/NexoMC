// Duplicate handling + sanity checks when mods / packs are added or imported.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { instDir } = require('./paths');
const { modInfo } = require('./jar');
const { findConflicts } = require('./conflicts');

// hash / mod-info caches keyed by path+size+mtime, so bulk imports do not re-read every existing file for every incoming one
const hashCache = new Map(), keyCache = new Map();
const sig = f => { const s = fs.statSync(f); return `${f}|${s.size}|${s.mtimeMs}`; };
const sha1 = f => {
  const k = sig(f); let h = hashCache.get(k);
  if (!h) { h = crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex'); hashCache.set(k, h); if (hashCache.size > 5000) hashCache.clear(); }
  return h;
};
// real Fabric API modules look like fabric-xyz-v1 / fabric-api-base; other mods that merely start with "fabric-" are not covered by Fabric API
const isFabricApiModule = d => /^fabric-.+-v\d+$/.test(d) || d === 'fabric-api-base' || d === 'fabric-api';
const isDir = f => { try { return fs.statSync(f).isDirectory(); } catch { return false; } };
const bare = n => n.replace(/\.disabled$/, '');

// Version compare: 1.10 > 1.9, 1.0 > 1.0-beta, build metadata after '+' ignored.
function cmpVersion(a, b) {
  const tok = v => String(v || '').split('+')[0].toLowerCase().match(/\d+|[a-z]+/g) || [];
  const pre = t => /^(alpha|beta|rc|pre|snapshot|dev)$/.test(t);
  const x = tok(a), y = tok(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const p = x[i], q = y[i];
    if (p === q) continue;
    if (p === undefined) return pre(q) ? 1 : -1;
    if (q === undefined) return pre(p) ? -1 : 1;
    const np = /^\d/.test(p), nq = /^\d/.test(q);
    if (np && nq) return +p > +q ? 1 : -1;
    if (pre(p) !== pre(q)) return pre(p) ? -1 : 1;
    return p > q ? 1 : -1;
  }
  return 0;
}

// "Sodium-fabric-0.6.0+mc1.21.jar" -> "sodium-fabric", "Pack (1).zip" -> "pack"
// Jars: strip any trailing version. Packs: only a dotted version (so "Pack 16x" and "Pack 32x" stay different).
const baseKey = n => {
  const b = bare(n).toLowerCase().replace(/\.(jar|zip)$/, '').replace(/\s*\(\d+\)$/, '');
  return (/\.jar$/.test(bare(n)) ? b.replace(/[-_+ ]?v?\d[\w.+-]*$/, '') : b.replace(/[-_ ]v?\d+(\.\d+)+[\w.+-]*$/, '')).trim();
};
const nameVersion = n => (bare(n).replace(/\.(jar|zip)$/, '').match(/\d+(\.\d+)*[\w.+-]*$/) || [''])[0];

const keyOf = (file, name) => {
  if (!/\.jar(\.disabled)?$/.test(name)) return { key: baseKey(name), version: nameVersion(name) };
  let c; try { c = sig(file); } catch { c = null; }
  if (c && keyCache.has(c)) return keyCache.get(c);
  const i = modInfo(file);
  const r = i.id ? { key: 'id:' + i.id, version: i.version || nameVersion(name), id: i.id } : { key: baseKey(name), version: nameVersion(name) };
  if (c) { keyCache.set(c, r); if (keyCache.size > 5000) keyCache.clear(); }
  return r;
};

// Decides what to do with an incoming file. -> { action:'add'|'skip'|'replace', old?, reason? }
function plan(destDir, src, name) {
  let existing = [];
  try { existing = fs.readdirSync(destDir); } catch { return { action: 'add' }; }
  const isJar = /\.jar$/.test(name);
  const same = existing.filter(f => (isJar ? /\.jar(\.disabled)?$/ : /\.zip$|^[^.]+$/.test(f)) && !isDir(path.join(destDir, f)));
  const h = isDir(src) ? null : sha1(src);
  const sz = h ? fs.statSync(src).size : 0;
  if (h) for (const f of same) if (fs.statSync(path.join(destDir, f)).size === sz && sha1(path.join(destDir, f)) === h) return { action: 'skip', old: f, reason: `duplicate of ${f}` };
  if (isDir(src)) return fs.existsSync(path.join(destDir, name)) ? { action: 'skip', old: name, reason: 'a folder with this name already exists' } : { action: 'add' };
  const k = keyOf(src, name);
  for (const f of same) {
    const o = keyOf(path.join(destDir, f), f);
    if (o.key !== k.key || k.key.length < 3) continue;
    const c = k.version && o.version ? cmpVersion(k.version, o.version)
      : fs.statSync(src).mtimeMs >= fs.statSync(path.join(destDir, f)).mtimeMs ? 1 : -1;
    if (c > 0) return { action: 'replace', old: f, reason: `newer than ${f}${o.version ? ` (${o.version} -> ${k.version})` : ''}` };
    return { action: 'skip', old: f, reason: `${f} is already installed${c < 0 ? ' and newer' : ''}` };
  }
  return { action: 'add' };
}

// Copies src into destDir applying plan(); records the outcome in res { added, skipped, replaced }.
function place(destDir, src, name, res) {
  const pl = plan(destDir, src, name);
  if (pl.action === 'skip') { res.skipped.push(`${name}: ${pl.reason}`); (res.duplicates = res.duplicates || []).push(name); return false; }
  fs.mkdirSync(destDir, { recursive: true });
  if (pl.action === 'replace') { fs.rmSync(path.join(destDir, pl.old), { force: true, recursive: true }); (res.replaced = res.replaced || []).push(`${name}: ${pl.reason}`); }
  if (isDir(src)) fs.cpSync(src, path.join(destDir, name), { recursive: true }); else fs.copyFileSync(src, path.join(destDir, name));
  res.added.push(name);
  return true;
}

// Problems in the installed mods: known conflicts, declared incompatibilities, missing dependencies, leftover duplicates.
function auditMods(pid) {
  const dir = path.join(instDir(pid), 'mods');
  let jars = [];
  try { jars = fs.readdirSync(dir).filter(f => f.endsWith('.jar')); } catch { return []; }
  const out = [];
  for (const c of findConflicts(pid)) out.push({ type: 'conflict', file: c.file, text: `${c.file} conflicts with ${c.keep}: ${c.reason}` });
  const info = jars.map(f => ({ f, ...modInfo(path.join(dir, f)) }));
  const have = new Set(), byId = new Map();
  for (const i of info) { if (i.id) { have.add(i.id); (byId.get(i.id) || byId.set(i.id, []).get(i.id)).push(i); } for (const p of i.provides) have.add(p); }
  for (const [id, list] of byId) if (list.length > 1) out.push({ type: 'duplicate', file: list[0].f, text: `${list.map(x => x.f).join(' and ')} are both "${id}" - keep only one` });
  const BUILTIN = new Set(['minecraft', 'java', 'fabricloader', 'fabric-loader', 'quilt_loader', 'quilt_base', 'mixinextras']);
  for (const i of info.filter(x => x.kind === 'fabric' || x.kind === 'quilt')) {
    for (const d of i.depends) {
      if (BUILTIN.has(d) || have.has(d)) continue;
      if (isFabricApiModule(d) && (have.has('fabric-api') || have.has('fabric'))) continue;
      out.push({ type: 'missing', file: i.f, dep: d, text: `${i.f} needs "${d}" which is not installed` });
    }
    for (const b of i.breaks) if (have.has(b)) out.push({ type: 'conflict', file: i.f, text: `${i.f} says it breaks "${b}", which is installed` });
  }
  return out.slice(0, 30);
}

// Removes exact duplicates and older versions of the same mod/pack already in the folder.
function cleanDuplicates(pid, type) {
  const sub = type === 'mod' ? 'mods' : type === 'shader' ? 'shaderpacks' : 'resourcepacks';
  const dir = path.join(instDir(pid), sub);
  let files = [];
  try { files = fs.readdirSync(dir).filter(f => !isDir(path.join(dir, f)) && (type === 'mod' ? /\.jar(\.disabled)?$/.test(f) : /\.zip(\.disabled)?$/.test(f))); } catch { return []; }
  const groups = new Map(), removed = [];
  for (const f of files) {
    const full = path.join(dir, f);
    const k = sha1(full);
    const g = groups.get('h' + k) || []; g.push(f); groups.set('h' + k, g);
  }
  const alive = [];
  for (const g of groups.values()) { g.sort((a, b) => (a.endsWith('.disabled') ? 1 : 0) - (b.endsWith('.disabled') ? 1 : 0) || a.length - b.length || a.localeCompare(b)); alive.push(g[0]); for (const f of g.slice(1)) { fs.rmSync(path.join(dir, f), { force: true }); removed.push(`${f} (same file as ${g[0]})`); } }
  const byKey = new Map();
  for (const f of alive.filter(x => !x.endsWith('.disabled'))) { const k = keyOf(path.join(dir, f), f); if (k.key.length < 3) continue; (byKey.get(k.key) || byKey.set(k.key, []).get(k.key)).push({ f, v: k.version, m: fs.statSync(path.join(dir, f)).mtimeMs }); }
  for (const g of byKey.values()) {
    if (g.length < 2) continue;
    g.sort((a, b) => (a.v && b.v ? cmpVersion(b.v, a.v) : 0) || b.m - a.m);
    for (const o of g.slice(1)) { fs.rmSync(path.join(dir, o.f), { force: true }); removed.push(`${o.f} (older than ${g[0].f})`); }
  }
  return removed;
}

// Tries to install every missing dependency from Modrinth (by mod id / slug). -> { installed:[], failed:[] }
async function fixMissing(pid) {
  const { installFor } = require('./content');
  const res = { installed: [], failed: [] };
  const deps = [...new Set(auditMods(pid).filter(w => w.type === 'missing').map(w => isFabricApiModule(w.dep) ? 'fabric-api' : w.dep))];
  for (const d of deps) {
    try { await installFor(pid, d, 'mod', () => {}); res.installed.push(d); } catch (e) { res.failed.push(`${d}: ${e.message}`); }
  }
  res.warnings = auditMods(pid);
  return res;
}

module.exports = { fixMissing, cmpVersion, plan, place, auditMods, cleanDuplicates };
