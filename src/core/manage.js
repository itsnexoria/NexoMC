// Storage manager: downloaded Java runtimes and Minecraft versions.
const fs = require('fs');
const path = require('path');
const { ROOT, RUNTIME } = require('./paths');
const { findJava, javaMajorFor, ensureJava } = require('./java');
const { loadProfiles } = require('./profiles');

async function size(p) {
  try {
    const st = await fs.promises.stat(p);
    if (!st.isDirectory()) return st.size;
    const es = await fs.promises.readdir(p);
    return (await Promise.all(es.map(e => size(path.join(p, e))))).reduce((a, b) => a + b, 0);
  } catch { return 0; }
}
const ls = d => { try { return fs.readdirSync(d, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name); } catch { return []; } };

async function storageInfo() {
  const profiles = loadProfiles();
  const need = {};
  const majors = await Promise.all(profiles.map(p => javaMajorFor(p.mc)));
  profiles.forEach((p, i) => { (need[majors[i]] = need[majors[i]] || []).push(p.name); });
  const javas = await Promise.all(ls(RUNTIME).filter(d => /^java-\d+$/.test(d)).map(async d => {
    const major = +d.slice(5);
    return { major, size: await size(path.join(RUNTIME, d)), usedBy: need[major] || [], ready: !!findJava(path.join(RUNTIME, d)) };
  }));
  javas.sort((a, b) => a.major - b.major);
  for (const m of Object.keys(need)) if (!javas.some(j => j.major === +m)) javas.push({ major: +m, size: 0, usedBy: need[m], ready: false });
  const versions = await Promise.all(ls(path.join(ROOT, 'versions')).map(async id => ({
    id, size: await size(path.join(ROOT, 'versions', id)),
    usedBy: profiles.filter(p => id === p.mc || id.endsWith('-' + p.mc)).map(p => p.name)
  })));
  versions.sort((a, b) => b.id.localeCompare(a.id, undefined, { numeric: true }));
  return { javas, versions };
}

const idle = () => { if (require('./launch').isRunning()) throw new Error('Close Minecraft first'); };

function removeJava(major) {
  idle();
  if (!Number.isInteger(+major)) throw new Error('bad version');
  fs.rmSync(path.join(RUNTIME, `java-${+major}`), { recursive: true, force: true });
}
function removeVersion(id) {
  idle();
  if (!/^[\w.+-]+$/.test(id) || /^\.+$/.test(id)) throw new Error('bad version');
  fs.rmSync(path.join(ROOT, 'versions', id), { recursive: true, force: true });
}
async function prepareJava(major, send) {
  return ensureJava(+major, (label, pct) => send && send('progress', { label, pct }));
}

module.exports = { storageInfo, removeJava, removeVersion, prepareJava };
