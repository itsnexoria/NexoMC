// Mod dependency graph, "why is this installed?" and curated suggestions.
const fs = require('fs');
const path = require('path');
const { instDir } = require('./paths');
const { getProfile } = require('./profiles');
const { modInfo } = require('./jar');
const { enc, getJSON, readJSON } = require('./util');

const MODRINTH = 'https://api.modrinth.com/v2';
// Provided by the loader/game, never a jar of their own.
const BUILTIN = new Set(['minecraft', 'java', 'fabricloader', 'fabric-loader', 'quilt_loader', 'quilt_base', 'forge', 'neoforge', 'fml', 'javafml', 'mixinextras', 'mixin']);

function scan(pid) {
  const dir = path.join(instDir(pid), 'mods');
  let files = []; try { files = fs.readdirSync(dir).filter(f => f.endsWith('.jar') || f.endsWith('.jar.disabled')); } catch { /* no mods */ }
  const mods = [];
  for (const f of files) {
    const i = modInfo(path.join(dir, f));
    mods.push({ file: f, enabled: f.endsWith('.jar'), id: i.id || f.replace(/\.jar(\.disabled)?$/, ''), name: i.name || i.id || f.replace(/\.jar(\.disabled)?$/, ''), version: i.version, kind: i.kind, depends: i.depends || [], provides: i.provides || [] });
  }
  return mods;
}

// Nodes + edges (from -> to means "from needs to"). Also the dependencies nothing provides.
function graph(pid) {
  const mods = scan(pid);
  const owner = new Map();
  for (const m of mods) { owner.set(m.id, m.id); for (const p of m.provides) owner.set(p, m.id); }
  const hasApi = owner.has('fabric-api');
  const edges = [], missing = [];
  for (const m of mods) for (const d of m.depends) {
    if (BUILTIN.has(d) || d === m.id) continue;
    const to = owner.get(d) || (hasApi && /^fabric-/.test(d) ? 'fabric-api' : null);
    if (to && to !== m.id) edges.push({ from: m.id, to });
    else if (!to && m.enabled) missing.push({ mod: m.id, needs: d });
  }
  const uniq = [...new Map(edges.map(e => [e.from + '>' + e.to, e])).values()];
  const need = new Map();
  for (const e of uniq) need.set(e.to, (need.get(e.to) || 0) + 1);
  return { nodes: mods.map(({ depends, provides, ...m }) => ({ ...m, dependents: need.get(m.id) || 0 })), edges: uniq, missing };
}

// Everything that (directly or through others) needs this mod.
function whyInstalled(pid, id) {
  const g = graph(pid);
  const byId = new Map(g.nodes.map(n => [n.id, n]));
  if (!byId.has(id)) throw new Error('Mod not found');
  const rev = new Map();
  for (const e of g.edges) (rev.get(e.to) || rev.set(e.to, []).get(e.to)).push(e.from);
  const direct = (rev.get(id) || []).map(x => byId.get(x)).filter(Boolean);
  const chains = [];
  const walk = (cur, trail) => {
    const up = (rev.get(cur) || []).filter(x => !trail.includes(x));
    if (!up.length) { if (trail.length > 1) chains.push([...trail].reverse()); return; }
    for (const u of up) { if (chains.length < 8) walk(u, [...trail, u]); }
  };
  walk(id, [id]);
  const roots = [...new Set(chains.map(c => c[0]))].map(x => byId.get(x)).filter(Boolean);
  const man = readJSON(path.join(instDir(pid), 'nexo-manifest.json'), {});
  const me = byId.get(id);
  const tracked = Object.values(man).some(m => m.file === me.file.replace(/\.disabled$/, ''));
  return {
    id, name: me.name, file: me.file, direct, roots,
    chains: chains.map(c => c.map(x => byId.get(x)?.name || x)),
    standalone: direct.length === 0,
    summary: direct.length
      ? `${direct.length} mod${direct.length === 1 ? ' needs' : 's need'} it${roots.length ? `; it ends up in your pack because of ${roots.slice(0, 3).map(r => r.name).join(', ')}${roots.length > 3 ? '...' : ''}` : ''}. Removing it would break them.`
      : `Nothing else needs it - it is here because you installed it${tracked ? ' (tracked by NexoMC)' : ''}. Safe to remove if you do not want it.`
  };
}

// ---- suggestions ----
const SUGGEST = {
  fabric: [
    ['fps', 'sodium', 'Faster rendering engine - the single biggest FPS boost'], ['fps', 'lithium', 'Optimizes game logic and physics'],
    ['fps', 'ferrite-core', 'Cuts memory use'], ['fps', 'immediatelyfast', 'Faster GUI, text and HUD rendering'], ['fps', 'modernfix', 'Fixes slow startup and memory leaks'],
    ['fps', 'entityculling', 'Skips rendering of hidden entities'], ['fps', 'moreculling', 'More face culling for blocks and models'], ['fps', 'dynamic-fps', 'Lowers FPS while the window is unfocused'],
    ['fps', 'c2me-fabric', 'Faster chunk loading and generation'], ['fps', 'krypton', 'Network stack optimizations'],
    ['qol', 'appleskin', 'Shows food and saturation values'], ['qol', 'mouse-tweaks', 'Better inventory mouse controls'], ['qol', 'jade', 'See what block or mob you are looking at'],
    ['qol', 'xaeros-minimap', 'Minimap with waypoints'], ['qol', 'xaeros-world-map', 'Full world map'], ['qol', 'modmenu', 'In-game mod list and config screens'],
    ['qol', 'no-chat-reports', 'Disables chat signing and reporting'], ['qol', 'inventory-profiles-next', 'Inventory sorting and auto-refill'], ['qol', 'shulkerboxtooltip', 'Preview shulker contents'],
    ['qol', 'iris', 'Shader pack support (works with Sodium)'], ['qol', 'logical-zoom', 'Smooth zoom key'], ['qol', 'sound-physics-remastered', 'Realistic reverb and echoes']
  ],
  forge: [
    ['fps', 'embeddium', 'Faster rendering engine (Sodium for Forge)'], ['fps', 'ferrite-core', 'Cuts memory use'], ['fps', 'modernfix', 'Fixes slow startup and memory leaks'],
    ['fps', 'immediatelyfast', 'Faster GUI and text rendering'], ['fps', 'entityculling', 'Skips rendering of hidden entities'], ['fps', 'canary', 'Optimizes game logic'],
    ['qol', 'appleskin', 'Shows food and saturation values'], ['qol', 'mouse-tweaks', 'Better inventory mouse controls'], ['qol', 'jade', 'See what block or mob you are looking at'],
    ['qol', 'xaeros-minimap', 'Minimap with waypoints'], ['qol', 'xaeros-world-map', 'Full world map'], ['qol', 'jei', 'Recipe and item viewer'], ['qol', 'oculus', 'Shader pack support (Iris for Forge)']
  ]
};
const sugCache = new Map();

async function suggestions(pid) {
  const p = getProfile(pid);
  const list = SUGGEST[p.loader === 'quilt' ? 'fabric' : p.loader];
  if (!list) return { items: [], note: p.loader === 'vanilla' ? 'Suggestions need a modded profile (Fabric, Quilt or Forge).' : '' };
  const loaders = p.loader === 'quilt' ? ['quilt', 'fabric'] : [p.loader];
  const key = `${p.mc}|${loaders.join()}`;
  let avail = sugCache.get(key);
  if (!avail) {
    const slugs = list.map(x => x[1]);
    const projects = await getJSON(`${MODRINTH}/projects?ids=${enc(JSON.stringify(slugs))}`);
    const checks = await Promise.all(projects.map(pr => getJSON(`${MODRINTH}/project/${pr.id}/version?game_versions=${enc(JSON.stringify([p.mc]))}&loaders=${enc(JSON.stringify(loaders))}`).then(v => [pr, v.length > 0], () => [pr, false])));
    avail = new Map(checks.map(([pr, ok]) => [pr.slug, { id: pr.id, title: pr.title, icon: pr.icon_url, ok }]));
    sugCache.set(key, avail);
  }
  // mod ids differ from Modrinth slugs in punctuation (ferrite-core / ferritecore, dynamic-fps / dynamic_fps): compare letters and digits only
  const norm = x => String(x || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const have = new Set(scan(pid).filter(m => m.enabled).flatMap(m => [norm(m.id), norm(m.name)]));
  const man = readJSON(path.join(instDir(pid), 'nexo-manifest.json'), {});
  const items = list.map(([cat, slug, why]) => {
    const a = avail.get(slug); if (!a || !a.ok) return null;
    const installed = Object.prototype.hasOwnProperty.call(man, a.id) || have.has(norm(slug)) || have.has(norm(slug.replace(/-(fabric|forge)$/, '')));
    return { category: cat, slug, title: a.title, icon: a.icon, why, installed };
  }).filter(Boolean);
  return { items, note: items.length ? '' : `No suggestions have a build for Minecraft ${p.mc} yet.` };
}

module.exports = { modGraph: graph, whyInstalled, suggestions };
