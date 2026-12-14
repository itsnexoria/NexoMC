// One-click mod collections (Modrinth project slugs).
const { getProfile } = require('./profiles');
const { installContent } = require('./content');

const COLLECTIONS = [
  { id: 'performance', name: 'Fabric performance', icon: 'zap', desc: 'Sodium, Lithium, FerriteCore, ImmediatelyFast, ModernFix, Krypton, EntityCulling and more',
    mods: ['fabric-api', 'sodium', 'lithium', 'ferrite-core', 'immediatelyfast', 'modernfix', 'krypton', 'entityculling', 'dynamic-fps', 'c2me-fabric', 'noisium', 'memoryleakfix'] },
  { id: 'pvp', name: 'PvP', icon: 'swords', desc: 'High FPS plus zoom, hit feedback and utilities',
    mods: ['fabric-api', 'sodium', 'lithium', 'ferrite-core', 'immediatelyfast', 'entityculling', 'modernfix', 'ok-zoomer', 'appleskin', 'mouse-tweaks'] },
  { id: 'visuals', name: 'Visuals', icon: 'sparkles', desc: 'Iris shaders, better textures and lighting',
    mods: ['fabric-api', 'sodium', 'iris', 'sodium-extra', 'reeses-sodium-options', 'continuity', 'lambdynamiclights', '3dskinlayers'] },
  { id: 'qol', name: 'Quality of life', icon: 'wrench', desc: 'Mod menu, minimaps, tooltips, inventory helpers',
    mods: ['fabric-api', 'modmenu', 'jade', 'xaeros-minimap', 'xaeros-world-map', 'appleskin', 'mouse-tweaks', 'inventory-profiles-next'] }
];

const list = () => COLLECTIONS.map(({ mods, ...c }) => ({ ...c, count: mods.length }));

async function installCollection(pid, id, send) {
  const c = COLLECTIONS.find(x => x.id === id);
  if (!c) throw new Error('Unknown collection');
  const p = getProfile(pid);
  if (p.loader !== 'fabric' && p.loader !== 'quilt') throw new Error('Collections need a Fabric or Quilt profile');
  const seen = new Set(), res = { installed: [], skipped: [] };
  for (let i = 0; i < c.mods.length; i++) {
    send('progress', { label: `${c.name}: ${c.mods[i]}`, pct: i / c.mods.length });
    try { (await installContent(c.mods[i], 'mod', p, m => send('log', m), seen)) ? res.installed.push(c.mods[i]) : res.skipped.push(c.mods[i]); }
    catch (e) { res.skipped.push(c.mods[i]); send('log', `${c.mods[i]}: ${e.message}`); }
  }
  send('progress', { label: 'Ready', pct: 0 });
  return res;
}

module.exports = { listCollections: list, installCollection };
