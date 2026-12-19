// Install Modrinth modpacks (.mrpack) as a new profile - from Modrinth or from a file on disk.
const fs = require('fs');
const os = require('os');
const path = require('path');
const AdmZip = require('adm-zip');
const { instDir } = require('./paths');
const { loadProfiles, saveProfiles, newProfile } = require('./profiles');
const { enc, getJSON, download } = require('./util');

const MODRINTH = 'https://api.modrinth.com/v2';
// Hosts the .mrpack spec allows for file downloads.
const HOSTS = ['cdn.modrinth.com', 'github.com', 'raw.githubusercontent.com', 'gitlab.com'];

async function searchPacks(query, offset = 0) {
  const facets = JSON.stringify([['project_type:modpack']]);
  const r = await getJSON(`${MODRINTH}/search?query=${enc(query || '')}&facets=${enc(facets)}&limit=20&offset=${Math.max(0, Math.min(1000, +offset || 0))}&index=${query ? 'relevance' : 'downloads'}`);
  return r.hits.map(h => ({
    id: h.project_id, title: h.title, description: h.description, icon: h.icon_url, downloads: h.downloads, author: h.author,
    loaders: (h.categories || []).filter(c => ['fabric', 'quilt', 'forge', 'neoforge'].includes(c))
  }));
}

const inside = (root, p) => { const r = path.resolve(root, p); return r.startsWith(root + path.sep) ? r : null; };
const allowedUrl = u => { try { const x = new URL(u); return x.protocol === 'https:' && HOSTS.includes(x.hostname); } catch { return false; } };

async function installMrpack(file, send) {
  const prog = (label, pct) => send('progress', { label, pct });
  let dest;
  try {
    const zip = new AdmZip(file);
    if (zip.getEntries().reduce((n, e) => n + (e.header.size || 0), 0) > 2 * 2 ** 30) throw new Error('Modpack is too large to unpack safely (over 2 GB)');
    const raw = zip.readAsText('modrinth.index.json');
    if (!raw) throw new Error('Not a valid .mrpack file');
    const idx = JSON.parse(raw);
    const dep = idx.dependencies || {};
    if (!dep.minecraft) throw new Error('Modpack does not say which Minecraft version it uses');
    if (dep.neoforge) throw new Error('This modpack needs NeoForge, which NexoMC does not support yet');
    if (!dep['fabric-loader'] && !dep['quilt-loader'] && !dep.forge) throw new Error('Unsupported modpack loader');

    const p = {
      ...newProfile(), name: String(idx.name || 'Modpack').slice(0, 60), mc: dep.minecraft,
      loader: dep.forge ? 'forge' : dep['quilt-loader'] ? 'quilt' : 'fabric',
      loaderVersion: dep.forge || dep['quilt-loader'] || dep['fabric-loader'], perfMods: false, optimizedOptions: false
    };
    dest = instDir(p.id);
    fs.mkdirSync(dest, { recursive: true });

    const files = (idx.files || []).filter(x => x.env?.client !== 'unsupported');
    const queue = [...files];
    let done = 0, abort = false;
    const worker = async () => {
      try { for (let x; !abort && (x = queue.shift());) {
        const out = inside(dest, x.path || '');
        if (!out) throw new Error('Unsafe path in modpack: ' + x.path);
        const url = (x.downloads || []).find(allowedUrl);
        if (!url) throw new Error('No trusted download link for ' + x.path);
        const want = x.hashes?.sha512 ? { alg: 'sha512', hex: x.hashes.sha512 } : x.hashes?.sha1 ? { alg: 'sha1', hex: x.hashes.sha1 } : undefined;
        try { await download(url, out, undefined, want); }
        catch (e) { if (/checksum/.test(e.message)) throw new Error('Hash mismatch: ' + x.path); await download(url, out, undefined, want); }   // one retry
        prog(`Installing ${p.name}`, ++done / files.length);
      } } catch (e) { abort = true; throw e; }
    };
    const results = await Promise.allSettled(Array.from({ length: 6 }, worker));
    const bad = results.find(r => r.status === 'rejected');
    if (bad) throw bad.reason;

    const entries = zip.getEntries().sort((a, b) => (a.entryName.startsWith('client-') ? 1 : 0) - (b.entryName.startsWith('client-') ? 1 : 0));   // client-overrides win
    for (const e of entries) {
      const m = e.entryName.match(/^(?:client-)?overrides\/(.+)$/);
      if (!m || e.isDirectory) continue;
      const out = inside(dest, m[1]);
      if (!out) continue;
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, e.getData());
    }
    const list = loadProfiles(); list.push(p); saveProfiles(list);
    prog('Modpack installed', 1);
    return p;
  } catch (e) {
    if (dest) fs.rmSync(dest, { recursive: true, force: true });
    throw e;
  }
}

async function installPack(projectId, send) {
  const prog = (label, pct) => send('progress', { label, pct });
  prog('Fetching modpack', -1);
  const versions = await getJSON(`${MODRINTH}/project/${enc(projectId)}/version`);
  const isPack = f => f.filename.endsWith('.mrpack');
  const v = versions.find(x => x.version_type === 'release' && x.files.some(isPack)) || versions.find(x => x.files.some(isPack));
  if (!v) throw new Error('No installable version found');
  const f = v.files.find(x => x.primary && isPack(x)) || v.files.find(isPack);
  const tmp = path.join(os.tmpdir(), `nexo-${Date.now()}.mrpack`);
  try {
    await download(f.url, tmp, p => prog('Downloading modpack', p));
    return await installMrpack(tmp, send);
  } finally { fs.rmSync(tmp, { force: true }); }
}

module.exports = { searchPacks, installPack, installMrpack };
