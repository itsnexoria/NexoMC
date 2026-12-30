// Worlds (list + backup) and screenshots for a profile.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { shell, nativeImage, clipboard } = require('electron');
const { instDir } = require('./paths');

const OPENABLE = ['logs', 'saves', 'screenshots', 'backups', 'mods', 'resourcepacks', 'shaderpacks', 'crash-reports'];

function dirSize(d) {
  let n = 0;
  try {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      n += e.isDirectory() ? dirSize(p) : fs.statSync(p).size;
    }
  } catch { /* ignore unreadable entries */ }
  return n;
}

function listWorlds(pid) {
  const d = path.join(instDir(pid), 'saves');
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d, { withFileTypes: true })
    .filter(e => e.isDirectory() && fs.existsSync(path.join(d, e.name, 'level.dat')))
    .map(e => {
      const p = path.join(d, e.name);
      return { name: e.name, size: dirSize(p), mtime: fs.statSync(path.join(p, 'level.dat')).mtimeMs };
    })
    .sort((a, b) => b.mtime - a.mtime);
}

async function dirSizeAsync(d) {
  try {
    const es = await fs.promises.readdir(d, { withFileTypes: true });
    const sizes = await Promise.all(es.map(e => { const p = path.join(d, e.name); return e.isDirectory() ? dirSizeAsync(p) : fs.promises.stat(p).then(x => x.size, () => 0); }));
    return sizes.reduce((a, b) => a + b, 0);
  } catch { return 0; }
}

async function listWorldsAsync(pid) {
  const d = path.join(instDir(pid), 'saves');
  let es;
  try { es = await fs.promises.readdir(d, { withFileTypes: true }); } catch { return []; }
  const out = await Promise.all(es.filter(e => e.isDirectory()).map(async e => {
    const p = path.join(d, e.name);
    try { const st = await fs.promises.stat(path.join(p, 'level.dat')); return { name: e.name, size: await dirSizeAsync(p), mtime: st.mtimeMs }; } catch { return null; }
  }));
  return out.filter(Boolean).sort((a, b) => b.mtime - a.mtime);
}

function backupWorld(pid, name) {
  const saves = path.join(instDir(pid), 'saves');
  const world = path.basename(String(name || ''));
  if (!world || world === '.' || world === '..' || world !== name || !fs.existsSync(path.join(saves, world))) throw new Error('World not found');
  const outDir = path.join(instDir(pid), 'backups');
  fs.mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 23);   // ms: a second backup must not overwrite the one being restored
  const out = path.join(outDir, `${world}-${stamp}.tar.gz`);
  const part = path.basename(out) + '.part';
  return new Promise((res, rej) => {
    // relative paths + cwd: a Windows "C:\\..." path would be read by GNU tar as a remote host
    const t = spawn('tar', ['-czf', part, '-C', saves, world], { cwd: outDir });
    const fail = e => { fs.rmSync(path.join(outDir, part), { force: true }); rej(e); };
    t.on('error', fail);
    t.on('close', c => {
      if (c !== 0) return fail(new Error('Backup failed'));
      fs.renameSync(path.join(outDir, part), out);
      res(path.basename(out));
    });
  });
}

const thumbCache = new Map();
async function listScreenshots(pid) {
  const d = path.join(instDir(pid), 'screenshots');
  if (!fs.existsSync(d)) return [];
  const shots = fs.readdirSync(d).filter(f => f.endsWith('.png'))
    .map(f => ({ file: f, mtime: fs.statSync(path.join(d, f)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime).slice(0, 60);
  const out = [];
  for (const s of shots) {
    const key = path.join(d, s.file) + '|' + s.mtime;
    let thumb = thumbCache.get(key);
    if (thumb === undefined) {
      const img = nativeImage.createFromPath(path.join(d, s.file));
      thumb = img.isEmpty() ? '' : img.resize({ width: 320 }).toDataURL();
      thumbCache.set(key, thumb);
      if (thumbCache.size > 300) thumbCache.delete(thumbCache.keys().next().value);
      await new Promise(r => setImmediate(r));
    }
    out.push({ ...s, thumb });
  }
  return out;
}

const showScreenshot = (pid, file) => shell.showItemInFolder(path.join(instDir(pid), 'screenshots', path.basename(file)));

function openSub(pid, sub) {
  if (!OPENABLE.includes(sub)) throw new Error('bad folder');
  const d = path.join(instDir(pid), sub);
  fs.mkdirSync(d, { recursive: true });
  return shell.openPath(d);
}

const shotPath = (pid, f) => {
  const full = path.join(instDir(pid), 'screenshots', path.basename(f));
  if (!full.endsWith('.png') || !fs.existsSync(full)) throw new Error('Screenshot not found');
  return full;
};
const shotFull = (pid, f) => 'data:image/png;base64,' + fs.readFileSync(shotPath(pid, f)).toString('base64');
const copyShot = (pid, f) => { clipboard.writeImage(nativeImage.createFromPath(shotPath(pid, f))); return true; };
async function deleteShot(pid, f) {
  const full = shotPath(pid, f);
  try { await shell.trashItem(full); } catch { fs.rmSync(full, { force: true }); }
  return true;
}

module.exports = { shotPath, shotFull, copyShot, deleteShot, listWorlds, listWorldsAsync, backupWorld, listScreenshots, showScreenshot, openSub };
