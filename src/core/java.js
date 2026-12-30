const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { RUNTIME, ROOT } = require('./paths');
const { download, getJSON, assertSafeArchive } = require('./util');

function javaMajor(mc) {
  if (!/^1\.\d+/.test(mc)) return 21;   // snapshots / new version scheme
  const [, minor, patch = 0] = mc.split('.').map(x => parseInt(x, 10) || 0);
  if (minor > 20 || (minor === 20 && patch >= 5)) return 21;
  if (minor >= 17) return 17;
  return 8;
}

function findJava(dir) {
  const exe = process.platform === 'win32' ? 'java.exe' : 'java';
  const walk = d => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { const r = walk(p); if (r) return r; }
      else if (e.name === exe && path.basename(d) === 'bin') return p;
    }
  };
  return fs.existsSync(dir) ? walk(dir) : null;
}

const pending = new Map();
function ensureJava(major, prog) {
  if (!pending.has(major)) pending.set(major, installJava(major, prog).finally(() => pending.delete(major)));
  return pending.get(major);
}

async function installJava(major, prog) {
  const dir = path.join(RUNTIME, `java-${major}`);
  const have = findJava(dir);
  if (have) return have;

  const osName = { win32: 'windows', darwin: 'mac', linux: 'linux' }[process.platform];
  // Apple Silicon has no native Java 8/16 build: those run through Rosetta
  const arch = process.arch === 'arm64' && !(process.platform === 'darwin' && major < 17) ? 'aarch64' : 'x64';
  const meta = await getJSON(`https://api.adoptium.net/v3/assets/latest/${major}/hotspot?architecture=${arch}&image_type=jre&os=${osName}&vendor=eclipse`, 0);
  const pkg = Array.isArray(meta) && meta[0]?.binary?.package;
  if (!pkg || !pkg.link || !/^[0-9a-f]{64}$/i.test(pkg.checksum || '')) throw new Error(`No verified Java ${major} download is available for this system`);
  const url = pkg.link;
  const archive = path.join(RUNTIME, `java-${major}.${process.platform === 'win32' ? 'zip' : 'tar.gz'}`);

  prog(`Downloading Java ${major}`, 0);
  await download(url, archive, p => prog(`Downloading Java ${major}`, p), { alg: 'sha256', hex: pkg.checksum });
  await assertSafeArchive(archive);
  prog(`Extracting Java ${major}`, -1);
  const tmp = dir + '.tmp';
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  try {
    await new Promise((res, rej) => {
      const t = spawn('tar', ['-xf', archive, '-C', tmp]);
      t.on('error', rej);
      t.on('close', c => (c === 0 ? res() : rej(new Error('Java extract failed'))));
    });
  } catch (e) { fs.rmSync(tmp, { recursive: true, force: true }); throw e; }
  fs.rmSync(archive, { force: true });
  fs.rmSync(dir, { recursive: true, force: true });
  fs.renameSync(tmp, dir);   // a half-extracted JRE can never be picked up

  const j = findJava(dir);
  if (!j) throw new Error('Java binary not found after extract');
  if (process.platform !== 'win32') fs.chmodSync(j, 0o755);
  return j;
}

// Asks Mojang which Java a version needs (falls back to a guess when offline).
const cache = new Map();
async function javaMajorFor(mc) {
  if (cache.has(mc)) return cache.get(mc);
  let m = null;
  // the version json is already on disk after the first launch: no network needed
  if (/^[\w.+-]{1,64}$/.test(String(mc))) {
    try { m = JSON.parse(fs.readFileSync(path.join(ROOT, 'versions', mc, `${mc}.json`), 'utf8')).javaVersion?.majorVersion || null; } catch { /* not downloaded yet */ }
  }
  if (!m) try {
    const man = await getJSON('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json');
    const e = man.versions.find(v => v.id === mc);
    if (e) m = (await getJSON(e.url)).javaVersion?.majorVersion || null;
  } catch { /* offline */ }
  if (m === 16) m = 17;   // no Java 16 runtime is published
  if (m) { cache.set(mc, m); return m; }
  return javaMajor(mc);
}

module.exports = { javaMajor, javaMajorFor, ensureJava, findJava };
