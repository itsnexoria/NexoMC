// Per-mod pin + note, keyed by jar name without ".disabled" so toggling keeps them.
const path = require('path');
const { instDir } = require('./paths');
const { readJSON, writeJSON } = require('./util');

const F = pid => path.join(instDir(pid), 'nexo-modmeta.json');
const key = f => path.basename(String(f || '')).replace(/\.disabled$/, '');

function getModMeta(pid) {
  const m = readJSON(F(pid), {});
  return m && typeof m === 'object' && !Array.isArray(m) ? m : {};
}

function setModMeta(pid, file, patch = {}) {
  const k = key(file);
  if (!k || k === '.' || k === '..') throw new Error('Invalid mod file');
  const m = getModMeta(pid);
  const cur = m[k] || {};
  const next = { pin: patch.pin === undefined ? !!cur.pin : !!patch.pin, note: patch.note === undefined ? cur.note || '' : String(patch.note).slice(0, 500) };
  if (!next.pin && !next.note) delete m[k]; else m[k] = next;
  writeJSON(F(pid), m);
  return m;
}

const isPinned = (pid, file) => !!getModMeta(pid)[key(file)]?.pin;

module.exports = { getModMeta, setModMeta, isPinned };
