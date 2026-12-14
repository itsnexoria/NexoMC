// Whole-profile export/import as one .nexopack file (zip: profile.json + mods, config, packs, options...).
const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');
const { instDir } = require('./paths');
const { getProfile, importProfile, sanitizeForExport } = require('./profiles');

const DIRS = ['mods', 'config', 'resourcepacks', 'shaderpacks', 'CustomSkinLoader'];
const FILES = ['options.txt', 'servers.dat', 'nexo-manifest.json'];

function exportBundle(pid, out, { saves = false } = {}) {
  const p = sanitizeForExport(getProfile(pid));
  const dir = instDir(pid);
  const z = new AdmZip();
  z.addFile('profile.json', Buffer.from(JSON.stringify(p, null, 2)));
  const dirs = saves ? [...DIRS, 'saves'] : DIRS;
  let n = 0;
  for (const d of dirs) if (fs.existsSync(path.join(dir, d))) { z.addLocalFolder(path.join(dir, d), 'game/' + d); n++; }
  for (const f of FILES) if (fs.existsSync(path.join(dir, f))) { z.addLocalFile(path.join(dir, f), 'game'); n++; }
  z.writeZip(out);
  return { folders: n, size: fs.statSync(out).size };
}

// Returns the new profile (not yet saved to profiles.json - the UI saves the list).
function importBundle(file) {
  const z = new AdmZip(file);
  const raw = z.readAsText('profile.json');
  if (!raw) throw new Error('Not a NexoMC bundle (profile.json missing)');
  let parsed; try { parsed = JSON.parse(raw); } catch { throw new Error('The bundle is damaged (profile.json is not valid)'); }
  const p = importProfile(parsed);
  const dest = instDir(p.id);
  fs.mkdirSync(dest, { recursive: true });
  let n = 0;
  for (const e of z.getEntries()) {
    if (e.isDirectory || !e.entryName.startsWith('game/')) continue;
    const rel = e.entryName.slice(5);
    const top = rel.split('/')[0];
    if (!DIRS.includes(top) && top !== 'saves' && !FILES.includes(rel)) continue;
    const out = path.resolve(dest, rel);
    if (!out.startsWith(dest + path.sep)) continue; // zip-slip guard
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, e.getData());
    n++;
  }
  return { profile: p, files: n };
}

module.exports = { exportBundle, importBundle };
