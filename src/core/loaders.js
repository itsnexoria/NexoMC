const fs = require('fs');
const path = require('path');
const { ROOT, RUNTIME } = require('./paths');
const { getJSON, writeJSON, download, fetchText } = require('./util');

const META = {
  fabric: { base: 'https://meta.fabricmc.net/v2/versions/loader', pick: l => l.find(x => x.loader.stable) || l[0] },
  quilt: { base: 'https://meta.quiltmc.org/v3/versions/loader', pick: l => l.find(x => !x.loader.version.includes('-')) || l[0] }
};
const forgeDir = path.join(RUNTIME, 'loaders');

const byVersion = (a, b) => a.localeCompare(b, undefined, { numeric: true });

// Works out which loader build to use. `pref` is an exact version, or empty for the best one.
async function resolveLoader(mc, loader, pref) {
  if (!/^[\w.+-]{1,64}$/.test(String(mc)) || /^\.+$/.test(mc)) throw new Error('Invalid Minecraft version');
  if (pref && (!/^[\w.+-]{1,64}$/.test(String(pref)) || /^\.+$/.test(pref))) throw new Error('Invalid loader version');
  if (loader === 'forge') {
    if (pref) return { version: pref };
    const j = await getJSON('https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json');
    const v = j.promos[`${mc}-recommended`] || j.promos[`${mc}-latest`];
    if (!v) throw new Error(`Forge has no build for Minecraft ${mc}`);
    return { version: v };
  }
  const m = META[loader];
  if (!m) throw new Error(`Unknown loader: ${loader}`);
  const all = await getJSON(`${m.base}/${mc}`);
  if (!all.length) throw new Error(`${loader} does not support ${mc}`);
  const entry = (pref && all.find(x => x.loader.version === pref)) || m.pick(all);
  return { version: entry.loader.version, base: m.base };
}

// Returns { custom } (Fabric/Quilt version id), { forge } (installer jar for MCLC/ForgeWrapper) or {} (vanilla).
async function installLoader(p, log) {
  const { mc, loader } = p;
  if (loader === 'vanilla') return {};

  if (loader === 'forge') {
    try {
      const { version } = await resolveLoader(mc, 'forge', p.loaderVersion);
      const jar = path.join(forgeDir, `forge-${mc}-${version}-installer.jar`);
      if (!fs.existsSync(jar)) {
        log(`Downloading Forge ${version}`);
        const url = `https://maven.minecraftforge.net/net/minecraftforge/forge/${mc}-${version}/forge-${mc}-${version}-installer.jar`;
        const sha1 = (await fetchText(url + '.sha1')).split(/\s+/)[0];
        if (!/^[0-9a-f]{40}$/i.test(sha1)) throw new Error('Forge checksum unavailable');
        await download(url, jar, undefined, { alg: 'sha1', hex: sha1 });
      }
      return { forge: jar };
    } catch (e) {
      const cached = fs.existsSync(forgeDir) && fs.readdirSync(forgeDir).filter(f => f.startsWith(`forge-${mc}-`)).sort(byVersion).pop();
      if (cached) return { forge: path.join(forgeDir, cached) };
      throw e;
    }
  }

  const vdir = path.join(ROOT, 'versions');
  // a pinned loader version that is already installed needs no network round trip at all
  if (p.loaderVersion && /^[\w.+-]{1,64}$/.test(p.loaderVersion) && /^[\w.+-]{1,64}$/.test(mc)) {
    const id = `${loader}-loader-${p.loaderVersion}-${mc}`;
    try { if (JSON.parse(fs.readFileSync(path.join(vdir, id, `${id}.json`), 'utf8')).id) return { custom: id }; } catch { /* not installed yet */ }
  }
  try {
    const { version, base } = await resolveLoader(mc, loader, p.loaderVersion);
    const id = `${loader}-loader-${version}-${mc}`;
    const f = path.join(vdir, id, `${id}.json`);
    let ok = false; try { ok = !!JSON.parse(fs.readFileSync(f, 'utf8')).id; } catch { /* missing or corrupt */ }
    if (!ok) writeJSON(f, await getJSON(`${base}/${mc}/${version}/profile/json`));
    return { custom: id };
  } catch (e) {
    const cached = fs.existsSync(vdir) && fs.readdirSync(vdir).filter(d => d.startsWith(`${loader}-loader-`) && d.endsWith(`-${mc}`)).sort(byVersion).pop();
    if (cached) return { custom: cached };
    throw e;
  }
}

module.exports = { installLoader, resolveLoader };
