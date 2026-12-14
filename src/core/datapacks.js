// Datapack manager: list / enable / disable / add / remove the packs in a world's datapacks folder.
// Enabled state lives in level.dat (Data.DataPacks.Enabled / Disabled), so changes need the game closed.
const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');
const nbt = require('./nbt');
const { worldDir, notRunning } = require('./worlds');

const T = nbt.T;
const dpDir = (pid, world) => path.join(worldDir(pid, world), 'datapacks');
const fileOk = f => { const b = path.basename(String(f)); if (!b || b !== f || b === '.' || b === '..') throw new Error('Bad file name'); return b; };

const text = d => {
  const walk = c => typeof c === 'string' ? c : Array.isArray(c) ? c.map(walk).join('') : c ? String(c.text || '') + (c.extra || []).map(walk).join('') : '';
  return walk(d).replace(/§./g, '').replace(/\s+/g, ' ').trim().slice(0, 200);
};

function packMeta(full, isDir) {
  try {
    if (isDir) {
      const m = JSON.parse(fs.readFileSync(path.join(full, 'pack.mcmeta'), 'utf8').replace(/^﻿/, ''));
      return { description: text(m.pack?.description), format: m.pack?.pack_format ?? null };
    }
    const z = new AdmZip(full), e = z.getEntry('pack.mcmeta');
    if (!e) return { description: '', format: null, invalid: true };
    const m = JSON.parse(e.getData().toString('utf8').replace(/^﻿/, ''));
    return { description: text(m.pack?.description), format: m.pack?.pack_format ?? null };
  } catch { return { description: '', format: null, invalid: true }; }
}

const strList = (root, key) => {
  const l = nbt.get(root, 'Data', 'DataPacks', key);
  return Array.isArray(l?.items) ? l.items.map(String) : [];
};

function listDatapacks(pid, world) {
  const d = dpDir(pid, world);
  const { root } = nbt.parse(fs.readFileSync(path.join(worldDir(pid, world), 'level.dat')));
  const on = new Set(strList(root, 'Enabled')), off = new Set(strList(root, 'Disabled'));
  let names = []; try { names = fs.readdirSync(d); } catch { /* no datapacks folder yet */ }
  return names.filter(n => !n.startsWith('.')).map(n => {
    const full = path.join(d, n);
    let st; try { st = fs.statSync(full); } catch { return null; }
    const isDir = st.isDirectory();
    if (!isDir && !/\.zip$/i.test(n)) return null;
    const id = 'file/' + n;
    return { file: n, dir: isDir, size: isDir ? 0 : st.size, enabled: on.has(id) || !off.has(id), known: on.has(id) || off.has(id), ...packMeta(full, isDir) };
  }).filter(Boolean).sort((a, b) => a.file.localeCompare(b.file));
}

function setLists(root, enabled, disabled) {
  let data = nbt.get(root, 'Data');
  if (!(data instanceof Map)) throw new Error('level.dat has no Data');
  let dp = nbt.get(root, 'Data', 'DataPacks');
  if (!(dp instanceof Map)) { dp = new Map(); data.set('DataPacks', { type: T.COMPOUND, value: dp }); }
  const mk = items => ({ type: T.LIST, value: { type: T.STRING, items } });
  dp.set('Enabled', mk(enabled)); dp.set('Disabled', mk(disabled));
}

function writeLevel(d, lv) {
  fs.copyFileSync(path.join(d, 'level.dat'), path.join(d, 'level.dat_nexo_old'));
  fs.writeFileSync(path.join(d, 'level.dat'), nbt.write(lv, { gzip: true }));
}

function toggleDatapack(pid, world, file, enable) {
  notRunning();
  const f = fileOk(file), d = worldDir(pid, world);
  if (!fs.existsSync(path.join(d, 'datapacks', f))) throw new Error('Datapack not found');
  const lv = nbt.parse(fs.readFileSync(path.join(d, 'level.dat')));
  const id = 'file/' + f;
  let on = strList(lv.root, 'Enabled').filter(x => x !== id), off = strList(lv.root, 'Disabled').filter(x => x !== id);
  if (enable) on = [...on, id]; else off = [...off, id];
  setLists(lv.root, on, off);
  writeLevel(d, lv);
  return listDatapacks(pid, world);
}

function addDatapacks(pid, world, paths) {
  notRunning();
  const dir = dpDir(pid, world);
  fs.mkdirSync(dir, { recursive: true });
  const res = { added: [], skipped: [] };
  for (const src of paths || []) {
    const name = path.basename(src);
    let st; try { st = fs.statSync(src); } catch { res.skipped.push(`${name}: not readable`); continue; }
    const isDir = st.isDirectory();
    if (!isDir && !/\.zip$/i.test(name)) { res.skipped.push(`${name}: only .zip files or folders`); continue; }
    if (packMeta(src, isDir).invalid) { res.skipped.push(`${name}: no valid pack.mcmeta - not a datapack`); continue; }
    if (fs.existsSync(path.join(dir, name))) { res.skipped.push(`${name}: already in this world`); continue; }
    if (isDir) fs.cpSync(src, path.join(dir, name), { recursive: true }); else fs.copyFileSync(src, path.join(dir, name));
    res.added.push(name);
  }
  return { ...res, list: listDatapacks(pid, world) };
}

function removeDatapack(pid, world, file) {
  notRunning();
  const f = fileOk(file), d = worldDir(pid, world);
  fs.rmSync(path.join(d, 'datapacks', f), { recursive: true, force: true });
  const lv = nbt.parse(fs.readFileSync(path.join(d, 'level.dat')));
  const id = 'file/' + f;
  setLists(lv.root, strList(lv.root, 'Enabled').filter(x => x !== id), strList(lv.root, 'Disabled').filter(x => x !== id));
  writeLevel(d, lv);
  return listDatapacks(pid, world);
}

module.exports = { listDatapacks, toggleDatapack, addDatapacks, removeDatapack };
