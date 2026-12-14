// Resource pack manager: reads pack.mcmeta/pack.png and edits options.txt "resourcePacks" (last entry = highest priority).
const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');
const { instDir } = require('./paths');

const HIDDEN = new Set(['NexoMC Menu Theme.zip', 'NexoMC Skin.zip']);
const optF = pid => path.join(instDir(pid), 'options.txt');

function readList(pid) {
  try {
    const l = fs.readFileSync(optF(pid), 'utf8').split(/\r?\n/).find(x => x.startsWith('resourcePacks:'));
    const j = l && JSON.parse(l.slice('resourcePacks:'.length));
    return Array.isArray(j) ? j.map(String) : ['vanilla'];
  } catch { return ['vanilla']; }
}

function text(d) {
  if (typeof d === 'string') return d;
  if (Array.isArray(d)) return d.map(text).join('');
  return d && typeof d === 'object' ? String(d.text ?? d.translate ?? '') + text(d.extra || '') : '';
}

function info(full, name) {
  const out = { file: name, description: '', format: null, icon: '', size: 0, dir: false };
  try {
    const st = fs.statSync(full); out.size = st.size; out.dir = st.isDirectory();
    let meta, png;
    if (out.dir) {
      meta = fs.readFileSync(path.join(full, 'pack.mcmeta'), 'utf8');
      try { const b = fs.readFileSync(path.join(full, 'pack.png')); if (b.length < 300000) png = b; } catch { /* no icon */ }
    } else {
      const z = new AdmZip(full);
      const m = z.getEntry('pack.mcmeta'), i = z.getEntry('pack.png');
      meta = m && m.header.size < 1e6 ? m.getData().toString('utf8') : '';
      if (i && i.header.size < 300000) png = i.getData();
    }
    const j = JSON.parse(String(meta).replace(/^﻿/, '') || '{}').pack || {};
    out.description = text(j.description).replace(/§./g, '').slice(0, 300);
    out.format = j.pack_format ?? j.min_format ?? null;
    if (png && png.subarray(0, 4).toString('hex') === '89504e47') out.icon = 'data:image/png;base64,' + png.toString('base64');
  } catch { out.invalid = true; }
  return out;
}

// { active: [top-first], available: [...], missing: [...] }
function listRpacks(pid) {
  const dir = path.join(instDir(pid), 'resourcepacks');
  let names = [];
  try { names = fs.readdirSync(dir).filter(f => { try { return !HIDDEN.has(f) && (f.endsWith('.zip') || fs.statSync(path.join(dir, f)).isDirectory()); } catch { return false; } }); } catch { /* none */ }   // a broken link only skips itself, it must not hide every pack
  const infos = new Map(names.map(n => [n, info(path.join(dir, n), n)]));
  const list = readList(pid);
  const active = [], missing = [];
  for (const id of [...list].reverse()) {
    if (!id.startsWith('file/')) continue;
    const n = id.slice(5);
    if (HIDDEN.has(n)) continue;
    infos.has(n) ? active.push(infos.get(n)) : missing.push(n);
  }
  const on = new Set(active.map(a => a.file));
  return { active, missing, available: names.filter(n => !on.has(n)).sort((a, b) => a.localeCompare(b)).map(n => infos.get(n)) };
}

// files: pack file names, top-first. Non-file entries (vanilla, mod_resources, ...) and hidden launcher packs stay.
function setRpacks(pid, files) {
  const dir = path.join(instDir(pid), 'resourcepacks');
  const seen = new Set(), clean = [];
  for (const f of files || []) {
    const n = path.basename(String(f));
    if (n !== f || n === '.' || n === '..' || seen.has(n) || HIDDEN.has(n) || !fs.existsSync(path.join(dir, n))) continue;
    seen.add(n); clean.push(n);
  }
  const old = readList(pid);
  const keep = old.filter(id => !id.startsWith('file/') || HIDDEN.has(id.slice(5)));
  const hiddenTop = keep.filter(id => id.startsWith('file/'));
  const base = keep.filter(id => !id.startsWith('file/'));
  const list = [...base, ...[...clean].reverse().map(n => 'file/' + n), ...hiddenTop];
  const f = optF(pid);
  const lines = fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split(/\r?\n/).filter(Boolean) : [];
  const i = lines.findIndex(l => l.startsWith('resourcePacks:'));
  const line = 'resourcePacks:' + JSON.stringify(list);
  if (i >= 0) lines[i] = line; else lines.push(line);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, lines.join('\n') + '\n');
  return listRpacks(pid);
}

module.exports = { listRpacks, setRpacks };
