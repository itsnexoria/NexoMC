const os = require('os');
const { file, ROOT } = require('./paths');
const { readJSON, writeJSON, getJSON } = require('./util');

const DEFAULTS = { autoUpdate: true, useSystemJava: true, accent: '#ef233c', accent2: '#ff4655', effects: true, glass: true, minimizeOnLaunch: false, snapshots: false, lastProfile: '', mode: 'dark', lang: 'en', discordRpc: false, discordId: '', discordShowServer: true, discordLookup: true, discordShowName: true, discordButtons: true, closeToTray: false, serverMonitor: true, offlineMode: false, onboarded: false };

const getSettings = () => ({ ...DEFAULTS, ...readJSON(file('settings.json'), {}) });
// Only plain, well-named keys with the same type as their default are stored; everything else is dropped.
function cleanSettings(s) {
  const out = {};
  for (const [k, v] of Object.entries(s && typeof s === 'object' ? s : {})) {
    if (!/^[a-z][A-Za-z0-9]{0,30}$/.test(k)) continue;
    const d = DEFAULTS[k];
    if (d !== undefined && typeof v !== typeof d) continue;
    if (typeof v === 'string' ? v.length > 200 : typeof v !== 'boolean' && !(typeof v === 'number' && Number.isFinite(v))) continue;
    out[k] = v;
  }
  if (out.accent && !/^#[0-9a-fA-F]{6}$/.test(out.accent)) delete out.accent;
  if (out.accent2 && !/^#[0-9a-fA-F]{6}$/.test(out.accent2)) delete out.accent2;
  if (out.mode && !['dark', 'light', 'auto'].includes(out.mode)) delete out.mode;
  if (out.discordId && !/^\d{15,22}$/.test(out.discordId)) out.discordId = '';
  return out;
}
const saveSettings = s => { writeJSON(file('settings.json'), { ...DEFAULTS, ...cleanSettings(s) }); return getSettings(); };

const getStats = () => readJSON(file('stats.json'), {});
const entry = (all, id) => { const e = (all[id] = all[id] || { ms: 0, launches: 0, history: [] }); if (!Array.isArray(e.history)) e.history = []; return e; };

// One finished game session: { startMs (click -> main menu), playMs, code }.
function addStat(id, ms, run = {}) {
  const all = getStats();
  const e = entry(all, id);
  e.ms += ms; e.launches += 1; e.last = Date.now();
  e.history = [...(e.history || []), { t: Date.now(), playMs: ms, startMs: run.startMs || null, code: run.code ?? 0 }].slice(-50);
  writeJSON(file('stats.json'), all);
}

// Average FPS the player noted for their latest session of this profile.
function logFps(id, fps) {
  fps = Math.round(+fps);
  if (!(fps > 0 && fps < 5000)) throw new Error('Enter an FPS between 1 and 5000');
  const all = getStats();
  const e = entry(all, id);
  if (!e.history.length) e.history.push({ t: Date.now(), playMs: 0, startMs: null, code: 0 });
  e.history[e.history.length - 1].fps = fps;
  writeJSON(file('stats.json'), all);
  return all;
}

const sysInfo = () => ({ totalGB: Math.floor(os.totalmem() / 2 ** 30), cpus: os.cpus().length, root: ROOT, version: require('../../package.json').version });

async function mcVersions() {
  const f = file('mcversions.json');
  let g;
  try { g = await getJSON('https://meta.fabricmc.net/v2/versions/game'); writeJSON(f, g); }
  catch { g = readJSON(f, null); }
  if (!Array.isArray(g)) return ['1.21.11'];
  const snaps = getSettings().snapshots;
  return g.filter(v => snaps || v.stable).map(v => v.version);
}

module.exports = { cleanSettings, getSettings, saveSettings, getStats, addStat, logFps, sysInfo, mcVersions };
