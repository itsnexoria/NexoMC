// Export a profile as a Modrinth .mrpack (mods found on Modrinth become download links, the rest are bundled).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const AdmZip = require('adm-zip');
const { instDir } = require('./paths');
const { getProfile } = require('./profiles');
const { resolveLoader } = require('./loaders');
const { UA } = require('./util');

const DEP_KEY = { fabric: 'fabric-loader', quilt: 'quilt-loader', forge: 'forge' };
const hash = (algo, buf) => crypto.createHash(algo).update(buf).digest('hex');

async function exportPack(pid, outFile) {
  const p = getProfile(pid);
  const dir = instDir(pid);
  const items = [];
  for (const [sub, ext] of [['mods', '.jar'], ['resourcepacks', '.zip'], ['shaderpacks', '.zip']]) {
    const d = path.join(dir, sub);
    if (!fs.existsSync(d)) continue;
    for (const f of fs.readdirSync(d).filter(x => x.endsWith(ext))) {
      const buf = fs.readFileSync(path.join(d, f));
      items.push({ rel: `${sub}/${f}`, buf, sha1: hash('sha1', buf), sha512: hash('sha512', buf) });
    }
  }

  let found = {};
  if (items.length) {
    try {
      const r = await fetch('https://api.modrinth.com/v2/version_files', {
        method: 'POST', headers: { ...UA, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(20000),
        body: JSON.stringify({ hashes: items.map(i => i.sha1), algorithm: 'sha1' })
      });
      if (r.ok) found = await r.json();
    } catch { /* offline: everything gets bundled instead */ }
  }

  const zip = new AdmZip();
  const files = [];
  for (const it of items) {
    const f = found[it.sha1]?.files.find(x => x.hashes.sha1 === it.sha1);
    if (f) files.push({ path: it.rel, hashes: { sha1: it.sha1, sha512: it.sha512 }, env: { client: 'required', server: 'required' }, downloads: [f.url], fileSize: it.buf.length });
    else zip.addFile(`overrides/${it.rel}`, it.buf);
  }
  if (fs.existsSync(path.join(dir, 'config'))) zip.addLocalFolder(path.join(dir, 'config'), 'overrides/config');
  if (fs.existsSync(path.join(dir, 'options.txt'))) zip.addLocalFile(path.join(dir, 'options.txt'), 'overrides');

  const deps = { minecraft: p.mc };
  if (DEP_KEY[p.loader]) deps[DEP_KEY[p.loader]] = (await resolveLoader(p.mc, p.loader, p.loaderVersion)).version;
  zip.addFile('modrinth.index.json', Buffer.from(JSON.stringify({ formatVersion: 1, game: 'minecraft', versionId: '1.0.0', name: p.name, files, dependencies: deps }, null, 2)));
  zip.writeZip(outFile);
  return { file: outFile, matched: files.length, bundled: items.length - files.length };
}

module.exports = { exportPack };
