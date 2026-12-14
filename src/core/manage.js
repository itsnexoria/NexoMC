// Storage manager: downloaded Java runtimes and Minecraft versions.
const fs = require('fs');
const path = require('path');
const { ROOT, RUNTIME } = require('./paths');
const { findJava, javaMajorFor, ensureJava } = require('./java');
const { loadProfiles } = require('./profiles');

function size(p) {
  let n = 0;
  try {
    const st = fs.lstatSync(p);
    if (!st.isDirectory()) return st.size;
    for (const e of fs.readdirSync(p)) n += size(path.join(p, e));
  } catch { /* gone */ }
  return n;
}
const ls = d => { try { return fs.readdirSync(d, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name); } catch { return []; } };

async function storageInfo() {
  const profiles = loadProfiles();
  const need = {};
  for (const p of profiles) { const m = await javaMajorFor(p.mc); (need[m] = need[m] || []).push(p.name); }
  const javas = ls(RUNTIME).filter(d => /^java-\d+$/.test(d)).map(d => {
    const major = +d.slice(5);
    return { major, size: size(path.join(RUNTIME, d)), usedBy: need[major] || [], ready: !!findJava(path.join(RUNTIME, d)) };
  }).sort((a, b) => a.major - b.major);
  for (const m of Object.keys(need)) if (!javas.some(j => j.major === +m)) javas.push({ major: +m, size: 0, usedBy: need[m], ready: false });
  const versions = ls(path.join(ROOT, 'versions')).map(id => ({
    id, size: size(path.join(ROOT, 'versions', id)),
    usedBy: profiles.filter(p => id === p.mc || id.includes(p.mc)).map(p => p.name)
  })).sort((a, b) => b.id.localeCompare(a.id, undefined, { numeric: true }));
  return { javas, versions };
}

function removeJava(major) {
  if (!Number.isInteger(+major)) throw new Error('bad version');
  fs.rmSync(path.join(RUNTIME, `java-${+major}`), { recursive: true, force: true });
}
function removeVersion(id) {
  if (!/^[\w.+-]+$/.test(id) || /^\.+$/.test(id)) throw new Error('bad version');
  fs.rmSync(path.join(ROOT, 'versions', id), { recursive: true, force: true });
}
async function prepareJava(major, send) {
  return ensureJava(+major, (label, pct) => send && send('progress', { label, pct }));
}

module.exports = { storageInfo, removeJava, removeVersion, prepareJava };
