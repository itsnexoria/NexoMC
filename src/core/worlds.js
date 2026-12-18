// World manager: info from level.dat, rename, duplicate, export, delete.
const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');
const { spawn } = require('child_process');
const { shell } = require('electron');
const { instDir } = require('./paths');
const nbt = require('./nbt');

const savesDir = pid => path.join(instDir(pid), 'saves');
const GAMEMODES = ['Survival', 'Creative', 'Adventure', 'Spectator'];
const DIFFS = ['Peaceful', 'Easy', 'Normal', 'Hard'];

function worldDir(pid, name) {
  const n = String(name || '');
  if (!n || n !== path.basename(n) || n === '.' || n === '..') throw new Error('Invalid world name');
  const d = path.join(savesDir(pid), n);
  if (!fs.existsSync(path.join(d, 'level.dat'))) throw new Error('World not found');
  return d;
}
const validName = n => {
  n = String(n || '').trim();
  if (!n || n.length > 64 || /[\\/:*?"<>|\x00-\x1f]/.test(n) || /^\.+$/.test(n)) throw new Error('Name can not be empty or contain \\ / : * ? " < > |');
  return n;
};
const notRunning = () => { try { if (require('./launch').isRunning()) throw new Error('Close Minecraft first'); } catch (e) { if (/Close Minecraft/.test(e.message)) throw e; } };
const readLevel = d => nbt.parse(fs.readFileSync(path.join(d, 'level.dat')));
const val = (root, ...k) => { const v = nbt.get(root, ...k); return typeof v === 'bigint' ? Number(v) : v; };

function worldInfo(pid, name) {
  const d = worldDir(pid, name);
  const { root } = readLevel(d);
  const spawnPt = { x: val(root, 'Data', 'SpawnX') ?? 0, y: val(root, 'Data', 'SpawnY') ?? 0, z: val(root, 'Data', 'SpawnZ') ?? 0 };
  const pos = nbt.get(root, 'Data', 'Player', 'Pos');
  const seed = nbt.get(root, 'Data', 'WorldGenSettings', 'seed') ?? nbt.get(root, 'Data', 'RandomSeed');
  const dim = nbt.get(root, 'Data', 'Player', 'Dimension');
  const icon = path.join(d, 'icon.png');
  return {
    name, levelName: val(root, 'Data', 'LevelName') || name,
    version: val(root, 'Data', 'Version', 'Name') || null,
    seed: seed != null ? String(seed) : null,
    gameMode: GAMEMODES[val(root, 'Data', 'GameType')] || null,
    difficulty: DIFFS[val(root, 'Data', 'Difficulty')] || null,
    hardcore: !!val(root, 'Data', 'hardcore'), cheats: !!val(root, 'Data', 'allowCommands'),
    spawn: spawnPt,
    player: pos?.items?.length === 3 ? { x: pos.items[0], y: pos.items[1], z: pos.items[2], dimension: typeof dim === 'string' ? dim : null,
      health: val(root, 'Data', 'Player', 'Health') ?? null, food: val(root, 'Data', 'Player', 'foodLevel') ?? null, level: val(root, 'Data', 'Player', 'XpLevel') ?? null } : null,
    dayTime: val(root, 'Data', 'DayTime') ?? null, gameTicks: val(root, 'Data', 'Time') ?? null,
    lastPlayed: val(root, 'Data', 'LastPlayed') ?? null,
    border: val(root, 'Data', 'BorderSize') ?? null,
    icon: fs.existsSync(icon) ? 'data:image/png;base64,' + fs.readFileSync(icon).toString('base64') : null
  };
}

function setLevelName(d, name) {
  const lv = readLevel(d);
  const data = nbt.get(lv.root, 'Data');
  if (data instanceof Map) data.set('LevelName', { type: nbt.T.STRING, value: name });
  fs.copyFileSync(path.join(d, 'level.dat'), path.join(d, 'level.dat_nexo_old'));
  fs.writeFileSync(path.join(d, 'level.dat'), nbt.write(lv, { gzip: true }));
}

function renameWorld(pid, name, to) {
  notRunning();
  const src = worldDir(pid, name), nn = validName(to);
  const dst = path.join(savesDir(pid), nn);
  if (nn !== name && nn.toLowerCase() !== name.toLowerCase() && fs.existsSync(dst)) throw new Error('A world with that name already exists');
  setLevelName(src, nn);
  if (nn !== name) fs.renameSync(src, dst);
  return nn;
}

function freeName(pid, base) {
  let n = `${base} copy`, i = 2;
  while (fs.existsSync(path.join(savesDir(pid), n))) n = `${base} copy ${i++}`;
  return n;
}

async function duplicateWorld(pid, name) {
  notRunning();
  const src = worldDir(pid, name);
  const nn = freeName(pid, name);
  const dst = path.join(savesDir(pid), nn);
  await fs.promises.cp(src, dst, { recursive: true });
  fs.rmSync(path.join(dst, 'session.lock'), { force: true });
  setLevelName(dst, nn);
  return nn;
}

const dirSize = d => { let n = 0; try { for (const e of fs.readdirSync(d, { withFileTypes: true })) n += e.isDirectory() ? dirSize(path.join(d, e.name)) : fs.statSync(path.join(d, e.name)).size; } catch { /* skip */ } return n; };

// .zip (worlds under 1 GB) or .tar.gz (larger); dest decides the extension.
async function exportWorld(pid, name, dest) {
  const d = worldDir(pid, name);
  if (/\.tar\.gz$/.test(dest)) {
    await new Promise((res, rej) => { const t = spawn('tar', ['-czf', dest, '-C', savesDir(pid), '--', name]); t.on('error', rej); t.on('close', c => (c ? rej(new Error('Export failed')) : res())); });
  } else {
    if (dirSize(d) > 0.5 * 2 ** 30) throw new Error('World is over 500 MB: export it as .tar.gz instead');
    const z = new AdmZip();
    z.addLocalFolder(d, name);
    z.writeZip(dest);
  }
  return { size: fs.statSync(dest).size };
}

async function deleteWorld(pid, name) {
  notRunning();
  const d = worldDir(pid, name);
  try { await shell.trashItem(d); } catch { fs.rmSync(d, { recursive: true, force: true }); }
  return true;
}

module.exports = { notRunning, worldInfo, renameWorld, duplicateWorld, exportWorld, deleteWorld, worldDir };
