// Import settings, mods, packs and worlds from TLauncher / a vanilla .minecraft folder.
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const path = require('path');
const AdmZip = require('adm-zip');
const { instDir } = require('./paths');
const { getProfile } = require('./profiles');
const { place, auditMods } = require('./dedupe');
const { jarKind, compatible } = require('./jar');

const exists = p => { try { return fs.existsSync(p); } catch { return false; } };
const home = os.homedir();

function mcDir() {
  if (process.platform === 'win32') return path.join(process.env.APPDATA || home, '.minecraft');
  if (process.platform === 'darwin') return path.join(home, 'Library/Application Support/minecraft');
  return path.join(home, '.minecraft');
}
function tlDir() {
  if (process.platform === 'win32') return path.join(process.env.APPDATA || home, '.tlauncher');
  if (process.platform === 'darwin') return path.join(home, 'Library/Application Support/tlauncher');
  return path.join(home, '.tlauncher');
}

function detect() {
  const out = [];
  if (exists(mcDir())) out.push({ label: 'TLauncher / Minecraft folder (.minecraft)', dir: mcDir() });
  if (exists(tlDir())) out.push({ label: 'TLauncher settings folder (.tlauncher)', dir: tlDir() });
  return out;
}

function readProps(dir) {
  for (const n of ['tlauncher-2.0.properties', 'tlauncher.properties']) {
    const f = path.join(dir, n);
    if (!exists(f)) continue;
    const props = {};
    for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([^#=\s][^=]*?)\s*=\s*(.*)$/);
      if (m) props[m[1]] = m[2];
    }
    return props;
  }
  return null;
}

const readJSONSafe = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

function guessVersion(id = '') {
  const m = String(id).match(/\b1\.\d{1,2}(?:\.\d{1,2})?\b/);
  const loader = /fabric/i.test(id) ? 'fabric' : /quilt/i.test(id) ? 'quilt' : /forge|optifine/i.test(id) ? 'forge' : 'vanilla';
  return { mc: m ? m[0] : null, loader };
}

function ramFromArgs(args = '') {
  const m = String(args).match(/-Xmx(\d+)([gGmM])/);
  if (!m) return null;
  const gb = m[2].toLowerCase() === 'g' ? +m[1] : +m[1] / 1024;
  return Math.max(1, Math.round(gb));
}

function collectNames(obj, out = new Set(), depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 6) return out;
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === 'string' && /^(displayName|username|name)$/.test(k) && /^\w{3,16}$/.test(v)) out.add(v);
    else if (typeof v === 'object') collectNames(v, out, depth + 1);
  }
  return out;
}

const listDir = (root, sub, test) => {
  const d = path.join(root, sub);
  return exists(d) ? fs.readdirSync(d).filter(n => test(n, path.join(d, n))) : [];
};
const isDir = (_, p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };

const score = r => {
  let n = 0;
  for (const [sub, w] of [['mods', 3], ['resourcepacks', 1], ['saves', 2], ['shaderpacks', 1]]) {
    try { n += w * fs.readdirSync(path.join(r, sub)).length; } catch {}
  }
  return n + (exists(path.join(r, 'options.txt')) ? 1 : 0);
};

function bestRoot(dir, guess) {
  const c = new Set([guess, dir, path.join(dir, '.minecraft'), path.join(dir, 'minecraft'), path.join(dir, 'game'), mcDir()]);
  for (const f of ['tlauncher_profiles.json', 'launcher_profiles.json'])
    for (const base of [dir, guess])
      for (const p of Object.values(readJSONSafe(path.join(base, f))?.profiles || {})) if (p.gameDir) c.add(p.gameDir);
  try { for (const v of fs.readdirSync(path.join(guess, 'versions'))) c.add(path.join(guess, 'versions', v)); } catch {}
  let best = guess, top = -1;
  for (const r of c) { if (!exists(r)) continue; const s = score(r); if (s > top) { top = s; best = r; } }
  return best;
}

function scan(dir) {
  const props = readProps(dir);
  let root = dir;
  let ramGB = null;
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (/gamedir/i.test(k) && v && exists(v)) root = v;
      if (/memory|xmx/i.test(k) && /^\d+$/.test(v) && +v >= 512) ramGB = Math.round(+v / 1024);
    }
    if (root === dir) root = mcDir();
  }
  root = bestRoot(dir, root);
  if (!exists(root)) throw new Error('Folder not found');

  const jars = listDir(root, 'mods', n => n.endsWith('.jar'));
  const kinds = { fabric: 0, quilt: 0, forge: 0, unknown: 0 };
  for (const j of jars) kinds[jarKind(path.join(root, 'mods', j))]++;

  const profiles = [];
  for (const f of ['tlauncher_profiles.json', 'launcher_profiles.json'])
    for (const [, p] of Object.entries(readJSONSafe(path.join(root, f))?.profiles || {})) {
      const g = guessVersion(p.lastVersionId);
      profiles.push({ name: p.name || p.lastVersionId || 'Profile', version: p.lastVersionId || '', mc: g.mc, loader: g.loader, ramGB: ramFromArgs(p.javaArgs) });
    }

  const accounts = new Set();
  collectNames(readJSONSafe(path.join(root, 'tlauncher_profiles.json'))?.accounts, accounts);
  collectNames(readJSONSafe(path.join(root, 'tlauncher_profiles.json'))?.authenticationDatabase, accounts);

  return {
    root, ramGB,
    options: exists(path.join(root, 'options.txt')),
    servers: exists(path.join(root, 'servers.dat')),
    counts: {
      mods: jars.length,
      resourcepacks: listDir(root, 'resourcepacks', n => n.endsWith('.zip') || n.length).length,
      shaderpacks: listDir(root, 'shaderpacks', n => n.length).length,
      saves: listDir(root, 'saves', isDir).length,
      screenshots: listDir(root, 'screenshots', n => n.endsWith('.png')).length
    },
    kinds, profiles: profiles.slice(0, 40), accounts: [...accounts].slice(0, 20)
  };
}

const modAllowed = (kind, loader) => compatible(kind, loader);

// opts: { root, profileId, items:{options,servers,mods,resourcepacks,shaderpacks,saves,screenshots}, skipIncompatible }
async function run(opts, send) {
  const p = getProfile(opts.profileId);
  const dest = instDir(p.id);
  fs.mkdirSync(dest, { recursive: true });
  const it = opts.items || {};
  const res = { copied: {}, skipped: {}, replaced: [], duplicates: [], notes: [], warnings: [] };
  const prog = (label, pct) => send('progress', { label, pct });
  const cp = (from, to) => fsp.cp(from, to, { recursive: true, force: false, errorOnExist: false });
  const root = opts.root;

  const steps = ['options', 'servers', 'resourcepacks', 'shaderpacks', 'saves', 'screenshots', 'mods'].filter(k => it[k]);
  let i = 0;
  for (const k of steps) {
    prog(`Importing ${k}`, i++ / steps.length);
    if (k === 'options' || k === 'servers') {
      const f = k === 'options' ? 'options.txt' : 'servers.dat';
      const to = path.join(dest, f);
      if (exists(path.join(root, f))) {
        if (exists(to)) await fsp.copyFile(to, `${to}.${Date.now()}.bak`);
        await fsp.copyFile(path.join(root, f), to);
        res.copied[k] = 1;
      }
    } else if (k === 'mods') {
      const src = path.join(root, 'mods');
      let skipped = 0; const r = { added: [], skipped: [], replaced: [], duplicates: [] };
      for (const j of listDir(root, 'mods', x => x.endsWith('.jar'))) {
        const ok = !opts.skipIncompatible || modAllowed(jarKind(path.join(src, j)), p.loader);
        if (ok && p.loader !== 'vanilla') place(path.join(dest, 'mods'), path.join(src, j), j, r); else skipped++;
      }
      res.copied.mods = r.added.length; res.skipped.mods = skipped + r.skipped.length;
      res.replaced.push(...r.replaced); res.duplicates.push(...r.duplicates); res.notes.push(...r.skipped);
      res.warnings = auditMods(p.id);
    } else if (k === 'resourcepacks' || k === 'shaderpacks') {
      const r = { added: [], skipped: [], replaced: [], duplicates: [] };
      for (const f of listDir(root, k, () => true)) place(path.join(dest, k), path.join(root, k, f), f, r);
      res.copied[k] = r.added.length; res.skipped[k] = r.skipped.length;
      res.replaced.push(...r.replaced); res.duplicates.push(...r.duplicates); res.notes.push(...r.skipped);
    } else if (k === 'saves' && exists(path.join(root, 'saves'))) {
      let n = 0;
      for (const w of listDir(root, 'saves', () => true)) {
        let name = w, i = 1;
        while (exists(path.join(dest, 'saves', name))) name = `${w} (imported${i > 1 ? ' ' + i : ''})`, i++;   // never merge into an existing world
        await cp(path.join(root, 'saves', w), path.join(dest, 'saves', name)); n++;
      }
      res.copied.saves = n;
    } else if (exists(path.join(root, k))) {
      await cp(path.join(root, k), path.join(dest, k));
      res.copied[k] = listDir(root, k, () => true).length;
    }
  }
  prog('Import complete', 1);
  return res;
}

module.exports = { detect, scan, run };
