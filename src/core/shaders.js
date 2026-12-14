// Shader pack switcher (Iris) with rough FPS-impact estimates.
const fs = require('fs');
const path = require('path');
const { instDir } = require('./paths');

// [pattern, impact 0..1 (share of FPS lost), tier]
const IMPACT = [
  [/potato|\blite\b|\blow\b|ultra.?fast|makeup.*(fast|low)/i, 0.10, 'Light'],
  [/complementary.*reimagined|reimagined/i, 0.28, 'Medium'],
  [/makeup/i, 0.2, 'Light'], [/miniature|vanilla.?plus|vanillaplus|kappa/i, 0.15, 'Light'],
  [/complementary.*unbound|unbound/i, 0.45, 'Heavy'],
  [/bsl|bliss|photon|solas|euphoria|rethinking|seus|sildur.*(extreme|high)|nostalgia|continuum|lux/i, 0.5, 'Heavy'],
  [/sildur|chocapic|mellow|insanity/i, 0.3, 'Medium']
];

const rate = name => { for (const [re, imp, tier] of IMPACT) if (re.test(name)) return { impact: imp, tier }; return { impact: 0.35, tier: 'Medium' }; };
const propsFile = pid => path.join(instDir(pid), 'config', 'iris.properties');

function readProps(pid) {
  const m = new Map();
  try { for (const l of fs.readFileSync(propsFile(pid), 'utf8').split(/\r?\n/)) { const i = l.indexOf('='); if (i > 0 && !l.startsWith('#')) m.set(l.slice(0, i), l.slice(i + 1)); } } catch { /* none yet */ }
  return m;
}

function listShaders(pid, baseFps) {
  const d = path.join(instDir(pid), 'shaderpacks');
  let files = [];
  try { files = fs.readdirSync(d).filter(f => { try { return f.endsWith('.zip') || fs.statSync(path.join(d, f)).isDirectory(); } catch { return false; } }); } catch { /* no folder */ }
  const props = readProps(pid);
  const active = props.get('enableShaders') === 'false' ? null : props.get('shaderPack') || null;
  const list = files.map(f => {
    const r = rate(f);
    return { file: f, name: f.replace(/\.zip$/, ''), ...r, estFps: baseFps ? Math.round(baseFps * (1 - r.impact)) : null };
  });
  return { active, list };
}

function setShader(pid, file) {
  const m = readProps(pid);
  if (file) {
    const d = path.join(instDir(pid), 'shaderpacks');
    if (!fs.existsSync(path.join(d, path.basename(file)))) throw new Error('Shader pack not found');
    m.set('shaderPack', path.basename(file)); m.set('enableShaders', 'true');
  } else m.set('enableShaders', 'false');
  fs.mkdirSync(path.dirname(propsFile(pid)), { recursive: true });
  fs.writeFileSync(propsFile(pid), [...m].map(([k, v]) => `${k}=${v}`).join('\n') + '\n');
  return listShaders(pid);
}

module.exports = { listShaders, setShader };
