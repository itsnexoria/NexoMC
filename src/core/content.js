const fs = require('fs');
const path = require('path');
const { instDir } = require('./paths');
const { getProfile } = require('./profiles');
const { isPinned } = require('./modmeta');
const { jarKind, compatible, iconOf } = require('./jar');
const { place, auditMods } = require('./dedupe');
const { enc, readJSON, writeJSON, getJSON, download } = require('./util');

const MODRINTH = 'https://api.modrinth.com/v2';
const PERF_MODS = ['fabric-api', 'sodium', 'lithium', 'ferrite-core', 'immediatelyfast', 'modernfix', 'krypton', 'entityculling'];
const PERF_FORGE = ['embeddium', 'ferrite-core', 'modernfix', 'immediatelyfast'];
const DIRS = { mod: 'mods', resourcepack: 'resourcepacks', shader: 'shaderpacks' };
const EXT = { mod: ['.jar', '.jar.disabled'], resourcepack: ['.zip'], shader: ['.zip'] };

const contentDir = (pid, type) => {
  if (!DIRS[type]) throw new Error('bad type');
  return path.join(instDir(pid), DIRS[type]);
};
const manifestF = pid => path.join(instDir(pid), 'nexo-manifest.json');

function modLoaders(p) {
  if (p.loader === 'fabric') return ['fabric'];
  if (p.loader === 'quilt') return ['quilt', 'fabric'];
  if (p.loader === 'forge') return ['forge'];
  throw new Error('Mods need the Fabric or Quilt loader (change it in Settings)');
}

async function installContent(project, type, p, log, seen = new Set(), depth = 0) {
  if (seen.has(project) || depth > 4) return false;
  seen.add(project);

  const dir = contentDir(p.id, type);
  let url = `${MODRINTH}/project/${enc(project)}/version?game_versions=${enc(JSON.stringify([p.mc]))}`;
  if (type === 'mod') url += `&loaders=${enc(JSON.stringify(modLoaders(p)))}`;
  const vs = await getJSON(url);
  if (!vs.length) { log(`skip ${project}: no ${p.mc} build`); return false; }

  const v = vs.find(x => x.version_type === 'release') || vs[0];
  const f = (v.files || []).find(x => x.primary) || (v.files || [])[0];
  if (!f) { log(`skip ${project}: release has no files`); return false; }
  const name = path.basename(String(f.filename));
  if (!name || /^\.+$/.test(name) || !/\.(jar|zip)$/i.test(name)) throw new Error(`Unsafe file name from Modrinth: ${name}`);
  const old = readJSON(manifestF(p.id), {})[v.project_id]?.file;
  const wasDisabled = !!old && old !== name && !fs.existsSync(path.join(dir, old)) && fs.existsSync(path.join(dir, old + '.disabled'));

  const exists = [name, name + '.disabled'].some(n => fs.existsSync(path.join(dir, n)));
  if (!exists) {
    const out = path.join(dir, name);
    try { await download(f.url, out, undefined, f.hashes?.sha512 ? { alg: 'sha512', hex: f.hashes.sha512 } : undefined); }
    catch (e) { throw new Error(/corrupted/.test(e.message) ? `Download of ${name} was corrupted, try again` : e.message); }
    log(`installed ${name}`);
    if (wasDisabled) fs.renameSync(out, out + '.disabled');   // keep a disabled mod disabled when updating it
  }
  // only now that the new file is verified is the old one removed
  if (old && old !== name) for (const o of [old, old + '.disabled']) fs.rmSync(path.join(dir, o), { force: true });
  const man = readJSON(manifestF(p.id), {});   // re-read: other installs may have written meanwhile
  man[v.project_id] = { file: name, type };
  writeJSON(manifestF(p.id), man);

  if (type === 'mod')
    for (const d of v.dependencies || [])
      if (d.dependency_type === 'required' && d.project_id)
        try { await installContent(d.project_id, 'mod', p, log, seen, depth + 1); }
        catch (e) { log(`dependency failed: ${e.message}`); }
  return true;
}

const installFor = (pid, project, type, log) => installContent(project, type, getProfile(pid), log);

async function updateAll(pid, log) {
  const p = getProfile(pid);
  const seen = new Set();
  try { const s = require('./backups').snapshotMods(pid); if (s) log(`mods snapshot saved: ${s}`); } catch (err) { log('snapshot: ' + err.message); }
  for (const [proj, e] of Object.entries(readJSON(manifestF(pid), {}))) {
    if (e.type === 'mod' && isPinned(pid, e.file)) { log(`skip ${e.file}: pinned`); continue; }
    try { await installContent(proj, e.type, p, log, seen); } catch (err) { log(`update ${proj}: ${err.message}`); }
  }
  return true;
}

const yieldLoop = () => new Promise(r => setImmediate(r));
// Async so reading hundreds of jar icons never freezes the window: the event loop gets a turn every 15 files.
async function listContent(pid, type) {
  const d = contentDir(pid, type);
  if (!fs.existsSync(d)) return [];
  const out = [];
  let n = 0;
  for (const f of fs.readdirSync(d)) {
    if (++n % 15 === 0) await yieldLoop();
    const full = path.join(d, f);
    let st; try { st = fs.statSync(full); } catch { continue; }
    const dir = st.isDirectory();
    if (dir ? type === 'mod' : !EXT[type].some(x => f.toLowerCase().endsWith(x))) continue;
    out.push({ file: f, dir, size: dir ? 0 : st.size, enabled: !f.endsWith('.disabled'), icon: iconOf(full) });
  }
  return out;
}

function removeContent(pid, type, file) {
  const f = path.basename(String(file || ''));
  if (!f || f === '.' || f === '..' || f !== file) throw new Error('bad file');
  if (!EXT[type].some(x => f.toLowerCase().endsWith(x)) && !(() => { try { return fs.statSync(path.join(contentDir(pid, type), f)).isDirectory(); } catch { return false; } })()) throw new Error('bad file');
  fs.rmSync(path.join(contentDir(pid, type), f), { force: true, recursive: true });
  const man = readJSON(manifestF(pid), {});
  for (const k of Object.keys(man)) if (man[k].file === f.replace(/\.disabled$/, '')) delete man[k];
  writeJSON(manifestF(pid), man);
  return listContent(pid, type);
}

function toggleMod(pid, file) {
  const d = contentDir(pid, 'mod');
  const f = path.basename(file);
  if (!EXT.mod.some(x => f.toLowerCase().endsWith(x))) throw new Error('bad file');
  const to = f.endsWith('.disabled') ? f.slice(0, -9) : f + '.disabled';
  fs.renameSync(path.join(d, f), path.join(d, to));
  return listContent(pid, 'mod');
}

async function searchContent(query, type, pid, offset = 0) {
  const p = getProfile(pid);
  const facets = [[`project_type:${type}`], [`versions:${p.mc}`]];
  if (type === 'mod') facets.push(modLoaders(p).map(l => `categories:${l}`));
  const idx = query ? 'relevance' : 'downloads';
  const r = await getJSON(`${MODRINTH}/search?query=${enc(query || '')}&facets=${enc(JSON.stringify(facets))}&limit=20&offset=${Math.max(0, Math.min(1000, +offset || 0))}&index=${idx}`);
  const man = readJSON(manifestF(pid), {});
  const have = id => { const e = man[id]; if (!e || e.type !== type) return false; const d = contentDir(pid, type); return [e.file, e.file + '.disabled'].some(n => fs.existsSync(path.join(d, n))); };
  return r.hits.map(h => ({ installed: have(h.project_id), id: h.project_id, title: h.title, description: h.description, icon: h.icon_url, downloads: h.downloads, author: h.author }));
}

// Manual install: copy user-chosen .jar mods and .zip resource/shader packs into the profile.
function addFiles(pid, type, paths) {
  const p = getProfile(pid);
  const res = { added: [], skipped: [], replaced: [], duplicates: [], warnings: [] };
  let mods = false;
  for (const src of paths || []) {
    const name = path.basename(src);
    const lower = name.toLowerCase();
    let t = type;
    let isDir = false; try { isDir = fs.statSync(src).isDirectory(); } catch {}
    if (isDir) {
      if (!fs.existsSync(path.join(src, 'pack.mcmeta')) && type !== 'shader') { res.skipped.push(`${name}: folder has no pack.mcmeta`); continue; }
      t = type === 'mod' ? 'resourcepack' : type;
    } else if (lower.endsWith('.jar')) t = 'mod';
    else if (lower.endsWith('.zip')) t = type === 'mod' ? 'resourcepack' : type;
    else { res.skipped.push(`${name}: only .jar and .zip files are supported`); continue; }
    if (t === 'mod') {
      if (p.loader === 'vanilla') { res.skipped.push(`${name}: this profile has no mod loader`); continue; }
      const kind = jarKind(src, p.loader);
      if (!compatible(kind, p.loader)) { res.skipped.push(`${name}: it is a ${kind} mod but this profile uses ${p.loader}`); continue; }
      mods = true;
    }
    place(contentDir(pid, t), src, name, res);
  }
  if (mods) res.warnings = auditMods(pid);
  return res;
}

module.exports = { PERF_MODS, PERF_FORGE, addFiles, installContent, installFor, updateAll, listContent, removeContent, toggleMod, searchContent };
