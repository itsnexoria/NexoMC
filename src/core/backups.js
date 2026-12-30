// World backup list / restore / delete / auto-backup with retention.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { instDir } = require('./paths');
const { listWorlds, backupWorld } = require('./library');

const dirOf = pid => path.join(instDir(pid), 'backups');
const safe = n => { const b = path.basename(String(n)); if (!/\.tar\.gz$/.test(b)) throw new Error('bad backup'); return b; };

function listBackups(pid) {
  const d = dirOf(pid);
  try {
    return fs.readdirSync(d).filter(f => f.endsWith('.tar.gz')).map(f => {
      const st = fs.statSync(path.join(d, f));
      return { file: f, world: f.replace(/-\d{4}-\d\d-\d\dT[\d-]+\.tar\.gz$/, ''), size: st.size, mtime: st.mtimeMs };
    }).sort((a, b) => b.mtime - a.mtime);
  } catch { return []; }
}

function deleteBackup(pid, file) { fs.rmSync(path.join(dirOf(pid), safe(file)), { force: true }); }

function prune(pid, keep) {
  const seen = {};
  for (const b of listBackups(pid)) {
    seen[b.world] = (seen[b.world] || 0) + 1;
    if (seen[b.world] > keep) deleteBackup(pid, b.file);
  }
}

// Replaces the world with the backup; the current copy is first saved as a backup so it can be undone.
async function restoreBackup(pid, file) {
  try { if (require('./launch').isRunning()) throw new Error('Close Minecraft before restoring a backup'); } catch (e) { if (/Close Minecraft/.test(e.message)) throw e; }
  const f = path.join(dirOf(pid), safe(file));
  if (!fs.existsSync(f)) throw new Error('Backup not found');
  await require('./util').assertSafeArchive(f);
  const world = listBackups(pid).find(b => b.file === file)?.world;
  const saves = path.join(instDir(pid), 'saves');
  fs.mkdirSync(saves, { recursive: true });
  if (world && fs.existsSync(path.join(saves, world))) await backupWorld(pid, world);
  // extract beside the worlds first: a failed restore must not cost the current copy
  const tmp = fs.mkdtempSync(path.join(saves, '.restore-'));
  try {
    await new Promise((res, rej) => {
      const t = spawn('tar', ['-xzf', path.basename(f), '-C', tmp], { cwd: dirOf(pid) });
      t.on('error', rej);
      t.on('close', c => (c === 0 ? res() : rej(new Error('Restore failed'))));
    });
    for (const n of fs.readdirSync(tmp)) {
      fs.rmSync(path.join(saves, n), { recursive: true, force: true });
      fs.renameSync(path.join(tmp, n), path.join(saves, n));
    }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  return world;
}

// Backs up every world changed since its newest backup, then prunes to `keep` per world.
async function autoBackup(pid, keep = 5, log = () => {}) {
  const have = listBackups(pid);
  for (const w of listWorlds(pid)) {
    const last = have.find(b => b.world === w.name);
    if (last && last.mtime > w.mtime) continue;
    try { await backupWorld(pid, w.name); log(`backed up world ${w.name}`); } catch (e) { log(`backup ${w.name}: ${e.message}`); }
  }
  prune(pid, Math.max(1, keep));
}

// ---- mod snapshots: the mods folder is zipped before updates so a bad update can be undone ----
const AdmZip = require('adm-zip');
const snapDir = pid => path.join(instDir(pid), 'mod-snapshots');
function snapshotMods(pid, keep = 3) {
  const mods = path.join(instDir(pid), 'mods');
  let files = []; try { files = fs.readdirSync(mods).filter(f => /\.jar(\.disabled)?$/.test(f)); } catch { return null; }
  if (!files.length) return null;
  fs.mkdirSync(snapDir(pid), { recursive: true });
  const z = new AdmZip();
  for (const f of files) z.addLocalFile(path.join(mods, f));
  const name = `mods-${new Date().toISOString().replace(/[:.]/g, '-')}.zip`;
  z.writeZip(path.join(snapDir(pid), name));
  for (const old of listModSnapshots(pid).slice(Math.max(1, keep))) fs.rmSync(path.join(snapDir(pid), old.file), { force: true });
  return name;
}
function listModSnapshots(pid) {
  try {
    return fs.readdirSync(snapDir(pid)).filter(f => /^mods-.*\.zip$/.test(f)).map(f => { const st = fs.statSync(path.join(snapDir(pid), f)); return { file: f, size: st.size, mtime: st.mtimeMs }; }).sort((a, b) => b.mtime - a.mtime);
  } catch { return []; }
}
// Replaces the current mods with the snapshot (the current set is snapshotted first, so this can be undone too).
function restoreModSnapshot(pid, file) {
  try { if (require('./launch').isRunning()) throw new Error('Close Minecraft before restoring mods'); } catch (e) { if (/Close Minecraft/.test(e.message)) throw e; }
  const b = path.basename(String(file));
  if (!/^mods-.*\.zip$/.test(b) || !fs.existsSync(path.join(snapDir(pid), b))) throw new Error('Snapshot not found');
  const z = new AdmZip(path.join(snapDir(pid), b));
  const mods = path.join(instDir(pid), 'mods');
  snapshotMods(pid);
  fs.mkdirSync(mods, { recursive: true });
  for (const f of fs.readdirSync(mods).filter(x => /\.jar(\.disabled)?$/.test(x))) fs.rmSync(path.join(mods, f), { force: true });
  let n = 0;
  for (const e of z.getEntries()) {
    const n2 = path.basename(e.entryName);
    if (e.isDirectory || n2 !== e.entryName || !/\.jar(\.disabled)?$/.test(n2)) continue;
    fs.writeFileSync(path.join(mods, n2), e.getData()); n++;
  }
  return n;
}

module.exports = { snapshotMods, listModSnapshots, restoreModSnapshot, listBackups, deleteBackup, restoreBackup, autoBackup };
