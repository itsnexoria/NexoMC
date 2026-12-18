const fs = require('fs');
const path = require('path');
const { shell } = require('electron');
const { ROOT, instDir } = require('./paths');
const { getProfile } = require('./profiles');
const { getAuth, offlineAs } = require('./accounts');
const { javaMajorFor, ensureJava } = require('./java');
const { installLoader } = require('./loaders');
const { PERF_MODS, PERF_FORGE, installContent } = require('./content');
const { getJSON, readJSON, writeJSON } = require('./util');
const { getSettings, addStat } = require('./settings');
const { applyTheme } = require('./theme');
const { tune } = require('./tune');
const { liveHint } = require('./doctor');
const { resolveConflicts } = require('./conflicts');
const { applySkin, ensureSkinMod } = require('./skins');
const { setPresence, noteGameLine } = require('./discord');
const { listAccounts } = require('./accounts');

const OPTIMIZED_OPTIONS = 'renderDistance:10\nsimulationDistance:8\nmaxFps:260\nenableVsync:false\nentityDistanceScaling:0.75\nparticles:1\nbiomeBlendRadius:1\n';

function jvmFlags(p, major, t) {
  const extra = (p.jvmArgs || '').split(/\s+/).filter(a => a.startsWith('-'));
  if (t) return [...t.flags, ...extra];
  const base = ['-XX:+UnlockExperimentalVMOptions', '-XX:+DisableExplicitGC', '-XX:+PerfDisableSharedMem'];
  const g1 = ['-XX:+UseG1GC', '-XX:MaxGCPauseMillis=130', '-XX:+ParallelRefProcEnabled', '-XX:G1NewSizePercent=30',
    '-XX:G1MaxNewSizePercent=40', '-XX:G1HeapRegionSize=8M', '-XX:G1ReservePercent=20', '-XX:G1MixedGCCountTarget=4',
    '-XX:InitiatingHeapOccupancyPercent=15', '-XX:SurvivorRatio=32', '-XX:MaxTenuringThreshold=1'];
  const gc = p.gc === 'zgc' && major >= 21 && major < 24 ? ['-XX:+UseZGC', '-XX:+ZGenerational'] : g1;
  return [...base, ...gc, ...extra];
}

// MCLC swallows network errors while fetching the base version json and then crashes with
// "reading 'id'". Fetch it ourselves (with retries) so it always finds it on disk.
async function ensureVersionJson(p, loader, log) {
  const dir = path.join(ROOT, 'versions', loader.custom || p.mc);
  const file = path.join(dir, `${p.mc}.json`);
  try { if (JSON.parse(fs.readFileSync(file, 'utf8')).id) return; } catch { /* missing or corrupt */ }
  let last;
  for (let i = 0; i < 3; i++) {
    try {
      const man = await getJSON('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json');
      const e = man.versions.find(v => v.id === p.mc);
      if (!e) throw new Error(`Minecraft ${p.mc} does not exist`);
      const json = await getJSON(e.url);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file, JSON.stringify(json, null, 4));
      log(`fetched ${p.mc}.json`);
      return;
    } catch (e) { last = e; await new Promise(r => setTimeout(r, 1500)); }
  }
  throw new Error(`Could not download the Minecraft ${p.mc} version info (${last.message}). Check your internet connection and try again.`);
}

let child = null;
let stopping = false;
let cancelled = false;
const checkCancel = () => { if (cancelled) throw new Error('Launch cancelled'); };

async function doLaunch(profileId, send) {
  const t00 = Date.now();
  const log = m => send('log', String(m));
  const prog = (label, pct) => send('progress', { label, pct });
  const p = getProfile(profileId);
  setPresence('launching', p);
  const dir = instDir(p.id);
  fs.mkdirSync(dir, { recursive: true });

  prog('Signing in', -1);
  let authorization, joinAs = null;
  const srv = p.server && (p.servers || []).find(x => x.address === p.server);
  if (srv && srv.as) { joinAs = offlineAs(srv.as); authorization = joinAs.auth; log(`joining ${srv.name || srv.address} as ${srv.as}`); }
  const authP = joinAs ? null : getAuth();
  if (authP) authP.catch(() => {});
  checkCancel();
  const major = await javaMajorFor(p.mc);
  const javaPath = p.javaPath && fs.existsSync(p.javaPath) ? p.javaPath : await ensureJava(major, prog);
  checkCancel();

  if (authP) authorization = await authP;
  checkCancel();
  prog(`Installing ${p.loader}`, -1);
  const loader = await installLoader(p, log);
  await ensureVersionJson(p, loader, log);
  checkCancel();

  checkCancel();
  // Performance mods are installed once per Minecraft version + loader: later launches are not slowed by network
  // checks, and a mod the player removed stays removed.
  const perfF = path.join(dir, 'nexo-perf.json');
  const perfSig = `${p.mc}|${p.loader}`;
  if (p.perfMods && (p.loader === 'fabric' || p.loader === 'forge') && readJSON(perfF, {}).sig !== perfSig) {
    const seen = new Set();
    const list = p.loader === 'forge' ? PERF_FORGE : PERF_MODS;
    for (let i = 0; i < list.length; i++) {
      checkCancel();
      prog(`Mods: ${list[i]}`, i / list.length);
      try { await installContent(list[i], 'mod', p, log, seen); }
      catch (e) { log(`mod ${list[i]}: ${e.message}`); }
    }
    writeJSON(perfF, { sig: perfSig });
  }
  checkCancel();

  if (p.autoConflicts !== false && p.loader !== 'vanilla') {
    const dis = resolveConflicts(p.id);
    for (const c of dis) log(`disabled ${c.file}: ${c.reason}`);
  }
  const backupP = p.autoBackup !== false ? require('./backups').autoBackup(p.id, 5, log).catch(e => log('backup: ' + e.message)) : null;
  const accs = listAccounts();
  const acct = joinAs ? joinAs.account : accs.list.find(a => a.id === accs.active);
  try { if (applySkin(p.id, acct, p.loader, log)) await ensureSkinMod(p, log); } catch (e) { log('skin: ' + e.message); }

  const optF = path.join(dir, 'options.txt');
  if (p.optimizedOptions && !fs.existsSync(optF)) fs.writeFileSync(optF, OPTIMIZED_OPTIONS);
  const th = applyTheme(p.id, p.menuTheme !== false);
  if (th.overridden) log('nexomod found: launcher menu theme disabled, nexomod controls the menus');
  else if (th.packs.length) log(`nexomod pack (${th.packs[0]}) placed above the launcher theme`);

  const t = p.autoTune !== false ? tune(p, major) : null;
  if (t) { log('auto-tune: ' + t.notes.join('; ')); }
  const ram = `${t ? t.ramGB : Math.max(1, Math.min(64, Math.round(+p.ramGB) || 4))}G`;
  const opts = {
    authorization, root: ROOT, javaPath,
    version: { number: p.mc, type: 'release', ...(loader.custom ? { custom: loader.custom } : {}) },
    ...(loader.forge ? { forge: loader.forge } : {}),
    memory: { min: ram, max: ram },
    customArgs: jvmFlags(p, major, t),
    overrides: { gameDirectory: dir },
    window: { width: Math.max(320, +p.width || 1280), height: Math.max(240, +p.height || 720), fullscreen: !!p.fullscreen }
  };
  if (p.server) {
    // --quickPlay* flags only exist on 1.20+; older versions crash on unknown arguments.
    const minor = +(p.mc.match(/^1\.(\d+)/)?.[1] ?? 99);
    if (minor >= 20) opts.quickPlay = { type: 'multiplayer', identifier: p.server };
    else {
      const [host, port] = p.server.split(':');
      opts.server = { host, port: port || '25565' };
    }
  }

  if (backupP) await backupP;
  checkCancel();
  const { Client } = require('minecraft-launcher-core');
  const client = new Client();
  const t0 = Date.now();
  let startMs = null;
  stopping = false;
  let mclcErr = '';
  client.on('debug', m => { log(m); const x = /Failed to start due to (.+?)(, closing)?\.?$/.exec(String(m)); if (x) mclcErr = x[1]; });
  const hinted = new Set();
  const onLine = m => {
    log(m);
    try { noteGameLine(String(m)); } catch { /* presence is optional */ }
    try { const h = liveHint(m); if (h && !hinted.has(h.title)) { hinted.add(h.title); send('hint', h); } } catch { /* hints are optional */ }
    if (startMs == null && /Sound engine started|Created: \d+x\d+x\d+ minecraft:textures\/atlas\/blocks|Backend library: LWJGL/.test(String(m))) {
      startMs = Date.now() - t00; send('startup', { ms: startMs }); setPresence('playing', p, { user: acct && acct.name });
    }
  };
  client.on('data', onLine);
  client.on('progress', e => prog(`Downloading ${e.type}`, e.total ? e.task / e.total : -1));
  let closed = false;
  client.on('close', code => {
    closed = true; child = null;
    log(`Game exited (${code})`);
    addStat(p.id, Date.now() - t0, { startMs, code });
    setPresence('menu');
    send('state', { running: false, crashed: code !== 0 && !stopping });
  });

  const proc = await client.launch(opts);
  child = closed ? null : proc;
  if (proc && cancelled && !closed) { stopping = true; proc.kill(); send('progress', { label: 'Cancelled', pct: 0 }); return; }
  if (!proc) { send('state', { running: false }); throw new Error(mclcErr ? `Launch failed: ${mclcErr}` : 'Launch failed - see Console'); }
  send('state', { running: true, minimize: getSettings().minimizeOnLaunch });
  prog('Running', 1);
}

let launching = false;
async function launch(profileId, send) {
  if (child || launching) throw new Error('Game already running');
  launching = true; cancelled = false;
  try { return await doLaunch(profileId, send); }
  catch (e) { setPresence('menu'); send('state', { running: false }); if (/Launch cancelled/.test(e.message)) { send('progress', { label: 'Cancelled', pct: 0 }); return; } throw e; }
  finally { launching = false; }
}

const isRunning = () => !!child || launching;

function stop() { if (child) { stopping = true; child.kill(); } else if (launching) cancelled = true; }

function openCrash(pid) {
  const d = path.join(instDir(pid), 'crash-reports');
  const files = fs.existsSync(d)
    ? fs.readdirSync(d).map(f => path.join(d, f)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
    : [];
  return shell.openPath(files[0] || instDir(pid));
}

module.exports = { ensureVersionJson, launch, stop, openCrash, isRunning };
