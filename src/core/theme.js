// NexoMC menu theme: a resource pack (custom title logo, panorama, buttons, backgrounds, splashes)
// that the launcher installs into the profile and enables in options.txt.
const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');
const { instDir } = require('./paths');
const { modId } = require('./jar');

const PACK = 'NexoMC Menu Theme.zip';
const SRC = path.join(__dirname, '..', 'assets', 'menu-pack');
const ID = `file/${PACK}`;

const parseList = (line, prefix) => {
  try { const v = JSON.parse(line.slice(prefix.length)); return Array.isArray(v) ? v : null; } catch { return null; }
};

function setPackEnabled(dir, enabled, top = []) {
  const f = path.join(dir, 'options.txt');
  if (!enabled && !top.length && !fs.existsSync(f)) return;
  const lines = fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split(/\r?\n/).filter(Boolean) : [];

  const i = lines.findIndex(l => l.startsWith('resourcePacks:'));
  let list = (i >= 0 && parseList(lines[i], 'resourcePacks:')) || ['vanilla'];
  list = list.filter(x => x !== ID);
  if (enabled) list.push(ID);
  const tops = top.map(n => `file/${n}`);
  list = list.filter(x => !tops.includes(x)).concat(tops);
  const line = 'resourcePacks:' + JSON.stringify(list);
  if (i >= 0) lines[i] = line; else lines.push(line);

  // Keep the game from pinning an "incompatible pack" warning on our pack.
  const j = lines.findIndex(l => l.startsWith('incompatibleResourcePacks:'));
  if (j >= 0) {
    const inc = parseList(lines[j], 'incompatibleResourcePacks:');
    if (inc) lines[j] = 'incompatibleResourcePacks:' + JSON.stringify(inc.filter(x => x !== ID));
  }
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(f, lines.join('\n') + '\n');
}

const isNexo = n => /nexomod/i.test(n);
const ls = d => { try { return fs.readdirSync(d); } catch { return []; } };

// "nexomod" (a mod or a resource pack in the profile) always wins over the launcher theme.
function nexomodState(dir) {
  const mods = path.join(dir, 'mods');
  const mod = ls(mods).some(f => f.endsWith('.jar') && (isNexo(f) || /^(nexomod|hudedit)$/.test(String(modId(path.join(mods, f)) || '').toLowerCase())));
  const packs = ls(path.join(dir, 'resourcepacks')).filter(f => isNexo(f) && !f.endsWith('.disabled') && f !== PACK);
  return { mod, packs };
}

function newest(d) {
  let m = 0;
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    m = Math.max(m, e.isDirectory() ? newest(p) : fs.statSync(p).mtimeMs);
  }
  return m;
}

function applyTheme(pid, enabled) {
  const dir = instDir(pid);
  const zipPath = path.join(dir, 'resourcepacks', PACK);
  const nx = nexomodState(dir);
  const overridden = nx.mod ? 'mod' : null; // the mod brings its own button/menu skin
  if (enabled && !overridden) {
    fs.mkdirSync(path.dirname(zipPath), { recursive: true });
    // rebuilt when the launcher version or any theme file changes (not just mtimes: an update can ship older-dated files)
    const sig = `${require('./util').UA['User-Agent']}|${newest(SRC)}`;
    const stamp = zipPath + '.sig';
    let fresh = false;
    try { fresh = fs.existsSync(zipPath) && fs.readFileSync(stamp, 'utf8') === sig; } catch { /* rebuild */ }
    if (!fresh) {
      const z = new AdmZip();
      z.addLocalFolder(SRC);
      z.writeZip(zipPath);
      try { fs.writeFileSync(stamp, sig); } catch { /* optional */ }
    }
  } else fs.rmSync(zipPath, { force: true });
  setPackEnabled(dir, enabled && !overridden, nx.packs);
  return { overridden, packs: nx.packs };
}

// Puts an extra pack (e.g. the skin pack) on top of the list in options.txt, or removes it.
function pinPack(dir, name, on) {
  const f = path.join(dir, 'options.txt');
  if (!on && !fs.existsSync(f)) return;
  const lines = fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split(/\r?\n/).filter(Boolean) : [];
  const i = lines.findIndex(l => l.startsWith('resourcePacks:'));
  let list = (i >= 0 && parseList(lines[i], 'resourcePacks:')) || ['vanilla'];
  list = list.filter(x => x !== `file/${name}`);
  if (on) list.push(`file/${name}`);
  const line = 'resourcePacks:' + JSON.stringify(list);
  if (i >= 0) lines[i] = line; else lines.push(line);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(f, lines.join('\n') + '\n');
}

module.exports = { applyTheme, pinPack };
