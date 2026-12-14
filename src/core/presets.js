const fs = require('fs');
const path = require('path');
const { instDir } = require('./paths');

const PRESETS = {
  performance: { renderDistance: 6, simulationDistance: 5, maxFps: 260, graphicsMode: 0, particles: 2, entityShadows: false, biomeBlendRadius: 0, enableVsync: false, renderClouds: '"false"' },
  balanced: { renderDistance: 10, simulationDistance: 8, maxFps: 260, graphicsMode: 1, particles: 1, entityShadows: true, biomeBlendRadius: 2, enableVsync: false, renderClouds: '"true"' },
  quality: { renderDistance: 16, simulationDistance: 12, maxFps: 144, graphicsMode: 2, particles: 0, entityShadows: true, biomeBlendRadius: 5, enableVsync: true, renderClouds: '"true"' }
};

// Merges a preset into the profile's options.txt, keeping every other setting.
function applyPreset(pid, name) {
  const preset = PRESETS[name];
  if (!preset) throw new Error('Unknown preset');
  const f = path.join(instDir(pid), 'options.txt');
  const map = new Map();
  if (fs.existsSync(f))
    for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
      const i = line.indexOf(':');
      if (i > 0) map.set(line.slice(0, i), line.slice(i + 1));
    }
  for (const [k, v] of Object.entries(preset)) map.set(k, String(v));
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, [...map].map(([k, v]) => `${k}:${v}`).join('\n') + '\n');
  return true;
}

module.exports = { applyPreset };
