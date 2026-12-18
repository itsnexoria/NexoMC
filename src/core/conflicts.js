// Finds (and disables) mods that are known to break each other.
const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');
const { instDir } = require('./paths');
const { modId } = require('./jar');

// keep: any of these present -> `drop` mods get disabled.
const RULES = [
  { keep: ['sodium'], drop: ['optifine', 'optifabric', 'canvas'], why: 'OptiFine/Canvas replace the renderer Sodium uses' },
  { keep: ['iris'], drop: ['optifine', 'optifabric', 'canvas'], why: 'Iris shaders do not work with OptiFine/Canvas' },
  { keep: ['lithium'], drop: ['starlight'], why: 'Starlight conflicts with Lithium on newer versions' },
  { keep: ['immediatelyfast'], drop: ['optifine'], why: 'OptiFine conflicts with ImmediatelyFast' },
  { keep: ['embeddium'], drop: ['optifine', 'rubidium', 'oculus'], why: 'Only one renderer mod can be active (Forge)' },
  { keep: ['ferritecore'], drop: ['memoryleakfix_old'], why: '' }
].filter(r => r.why);

const idCache = new Map();
function ids(file) {
  let st = null;
  try { st = fs.statSync(file); } catch { /* fall through to the uncached path */ }
  const key = st && `${file}|${st.size}|${st.mtimeMs}`;
  if (key && idCache.has(key)) return new Set(idCache.get(key));
  const out = idsUncached(file);
  if (key) { if (idCache.size > 2000) idCache.clear(); idCache.set(key, out); }
  return new Set(out);
}
function idsUncached(file) {
  const name = path.basename(file).toLowerCase();
  const out = new Set();
  const id = modId(file);
  if (id) out.add(id.toLowerCase());
  const KNOWN = ['optifine', 'optifabric', 'sodium', 'iris', 'lithium', 'starlight', 'canvas', 'immediatelyfast', 'embeddium', 'rubidium', 'oculus'];
  // a real mod id is authoritative; only fall back to whole-word filename matches (so "sodium-extra" or "ArtCanvas" are not mistaken)
  if (!id) for (const m of KNOWN) if (new RegExp(`(^|[^a-z])${m}([^a-z]|$)`).test(name)) out.add(m);
  if (!out.has('optifine')) {
    try { if (new AdmZip(file).getEntries().some(e => e.entryName.startsWith('optifine/') || e.entryName.startsWith('net/optifine/'))) out.add('optifine'); } catch { /* unreadable */ }
  }
  return out;
}

function findConflicts(pid) {
  const dir = path.join(instDir(pid), 'mods');
  let jars = [];
  try { jars = fs.readdirSync(dir).filter(f => f.endsWith('.jar')); } catch { return []; }
  const info = jars.map(f => ({ f, ids: ids(path.join(dir, f)) }));
  const out = [];
  for (const r of RULES) {
    const keeper = info.find(i => r.keep.some(k => i.ids.has(k)));
    if (!keeper) continue;
    for (const i of info) if (i !== keeper && r.drop.some(d => i.ids.has(d)) && !out.some(o => o.file === i.f))
      out.push({ file: i.f, keep: keeper.f, reason: r.why });
  }
  return out;
}

// Renames to .disabled (reversible from the Content tab).
function resolveConflicts(pid) {
  const dir = path.join(instDir(pid), 'mods');
  const list = findConflicts(pid);
  for (const c of list) fs.renameSync(path.join(dir, c.file), path.join(dir, c.file + '.disabled'));
  return list;
}

module.exports = { findConflicts, resolveConflicts };
