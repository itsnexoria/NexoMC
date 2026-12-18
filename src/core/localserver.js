// One-click local server per profile: download (vanilla / Fabric / Paper), run, console, properties, world import.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { once } = require('events');
const { DATA, instDir } = require('./paths');
const { getJSON, download } = require('./util');
const { getProfile } = require('./profiles');
const { ensureJava, javaMajorFor } = require('./java');

const srvDir = pid => { instDir(pid); return path.join(DATA, 'servers', pid); };
const procs = new Map();   // pid -> { child, lines, state }
const KINDS = ['vanilla', 'fabric', 'paper'];
const PROPS = { port: 'server-port', motd: 'motd', maxPlayers: 'max-players', onlineMode: 'online-mode', gamemode: 'gamemode', difficulty: 'difficulty', pvp: 'pvp', viewDistance: 'view-distance' };

const readProps = d => {
  const out = {}; try { for (const l of fs.readFileSync(path.join(d, 'server.properties'), 'utf8').split(/\r?\n/)) { const m = /^([^#=\s][^=]*)=(.*)$/.exec(l); if (m) out[m[1]] = m[2]; } } catch { /* not created yet */ }
  return out;
};
function writeProps(d, patch) {
  const f = path.join(d, 'server.properties');
  let lines = fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split(/\r?\n/) : [];
  for (const [k, v] of Object.entries(patch)) {
    const val = String(v).replace(/[\r\n]/g, ' '); let hit = false;
    lines = lines.map(l => (l.startsWith(k + '=') ? (hit = true, `${k}=${val}`) : l));
    if (!hit) lines.push(`${k}=${val}`);
  }
  fs.writeFileSync(f, lines.join('\n'));
}

async function jarSource(kind, mc) {
  if (kind === 'vanilla') {
    const man = await getJSON('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json');
    const v = man.versions.find(x => x.id === mc); if (!v) throw new Error(`Unknown Minecraft version ${mc}`);
    const s = (await getJSON(v.url)).downloads?.server; if (!s) throw new Error(`No server download for ${mc}`);
    return { url: s.url, hash: { alg: 'sha1', hex: s.sha1 } };
  }
  if (kind === 'fabric') {
    const [l] = (await getJSON(`https://meta.fabricmc.net/v2/versions/loader/${encodeURIComponent(mc)}`)).filter(x => x.loader.stable);
    const [i] = (await getJSON('https://meta.fabricmc.net/v2/versions/installer')).filter(x => x.stable);
    if (!l || !i) throw new Error(`Fabric does not support ${mc}`);
    return { url: `https://meta.fabricmc.net/v2/versions/loader/${encodeURIComponent(mc)}/${l.loader.version}/${i.version}/server/jar` };
  }
  if (kind === 'paper') {
    // PaperMC's v2 API was shut down; the Fill v3 service replaces it.
    const builds = await getJSON(`https://fill.papermc.io/v3/projects/paper/versions/${encodeURIComponent(mc)}/builds`);
    const b = (Array.isArray(builds) ? builds : []).filter(x => String(x.channel).toUpperCase() === 'STABLE').sort((x, y) => y.id - x.id)[0];
    const dl = b?.downloads?.['server:default'];
    if (!dl?.url || !/^https:\/\//.test(dl.url)) throw new Error(`No stable Paper build for ${mc}`);
    const sha = dl.checksums?.sha256;
    return { url: dl.url, hash: /^[0-9a-f]{64}$/i.test(sha || '') ? { alg: 'sha256', hex: sha } : undefined };
  }
  throw new Error('Unknown server type');
}

function serverStatus(pid) {
  const p = getProfile(pid), d = srvDir(pid), meta = path.join(d, 'nexo-server.json');
  let info = null; try { info = JSON.parse(fs.readFileSync(meta, 'utf8')); } catch { /* none */ }
  const pr = readProps(d), run = procs.get(pid);
  return {
    mc: p.mc, dir: d, installed: !!info && fs.existsSync(path.join(d, 'server.jar')), kind: info?.kind || null, serverMc: info?.mc || null,
    state: run?.state || 'stopped', eula: fs.existsSync(path.join(d, 'eula.txt')) && /eula=true/.test(fs.readFileSync(path.join(d, 'eula.txt'), 'utf8')),
    props: Object.fromEntries(Object.entries(PROPS).map(([k, v]) => [k, pr[v] ?? null])),
    worlds: fs.existsSync(path.join(instDir(pid), 'saves')) ? fs.readdirSync(path.join(instDir(pid), 'saves')).filter(n => fs.existsSync(path.join(instDir(pid), 'saves', n, 'level.dat'))) : [],
    hasWorld: fs.existsSync(path.join(d, 'world', 'level.dat'))
  };
}

async function installServer(pid, kind, prog = () => {}) {
  if (!KINDS.includes(kind)) throw new Error('Pick vanilla, Fabric or Paper');
  if (procs.get(pid)) throw new Error('Stop the server first');
  const p = getProfile(pid), d = srvDir(pid);
  const src = await jarSource(kind, p.mc);
  prog(`Downloading ${kind} server ${p.mc}`, 0);
  await download(src.url, path.join(d, 'server.jar'), x => prog(`Downloading ${kind} server ${p.mc}`, x), src.hash);
  fs.writeFileSync(path.join(d, 'nexo-server.json'), JSON.stringify({ kind, mc: p.mc }));
  return serverStatus(pid);
}

// Copies a world from the profile into the server (the current server world is moved to world.old).
function importWorld(pid, name) {
  if (procs.get(pid)) throw new Error('Stop the server first');
  const src = path.join(instDir(pid), 'saves', String(name));
  if (name !== path.basename(String(name)) || !fs.existsSync(path.join(src, 'level.dat'))) throw new Error('World not found');
  const d = srvDir(pid), dst = path.join(d, 'world');
  fs.mkdirSync(d, { recursive: true });
  if (fs.existsSync(dst)) { fs.rmSync(path.join(d, 'world.old'), { recursive: true, force: true }); fs.renameSync(dst, path.join(d, 'world.old')); }
  fs.cpSync(src, dst, { recursive: true });
  fs.rmSync(path.join(dst, 'session.lock'), { force: true });
  return serverStatus(pid);
}

function setProps(pid, patch) {
  const out = {};
  for (const [k, v] of Object.entries(patch || {})) if (PROPS[k] && v !== null && v !== '') out[PROPS[k]] = v;
  if (out['server-port'] != null && !(+out['server-port'] >= 1024 && +out['server-port'] <= 65535)) throw new Error('Port must be 1024-65535');
  fs.mkdirSync(srvDir(pid), { recursive: true });
  writeProps(srvDir(pid), out);
  return serverStatus(pid);
}

async function startServer(pid, send, { acceptEula = false } = {}) {
  if (procs.get(pid)) throw new Error('Already running');
  const st = serverStatus(pid); if (!st.installed) throw new Error('Install the server first');
  const d = st.dir;
  if (!st.eula) {
    if (!acceptEula) throw new Error('EULA not accepted');
    fs.writeFileSync(path.join(d, 'eula.txt'), '# Accepted in NexoMC, see https://aka.ms/MinecraftEULA\neula=true\n');
  }
  const p = getProfile(pid), rec = { child: null, lines: [], state: 'starting' };
  procs.set(pid, rec);
  const emit = () => send('server:state', { id: pid, state: rec.state });
  const push = s => { for (const line of String(s).split(/\r?\n/)) if (line) { rec.lines.push(line); if (rec.lines.length > 600) rec.lines.shift(); send('server:log', { id: pid, line }); if (rec.state === 'starting' && /Done \(.*\)! For help/.test(line)) { rec.state = 'running'; emit(); } } };
  try {
    emit();
    const java = p.javaPath && fs.existsSync(p.javaPath) ? p.javaPath : await ensureJava(await javaMajorFor(st.serverMc || p.mc), (m) => push(`[nexo] ${m}`));
    const mem = Math.max(1, Math.min(32, p.ramGB || 2));
    if (rec.cancel) throw new Error('Server start cancelled');
    rec.child = spawn(java, [`-Xmx${mem}G`, `-Xms${Math.min(mem, 1)}G`, '-jar', 'server.jar', 'nogui'], { cwd: d });
  } catch (e) { procs.delete(pid); send('server:state', { id: pid, state: 'stopped' }); throw e; }
  rec.child.stdin.on('error', () => {});   // writing 'stop' to an already-exited server must not crash the launcher (async EPIPE)
  rec.child.stdout.on('data', push); rec.child.stderr.on('data', push);
  rec.child.on('error', e => { push(`[nexo] ${e.message}`); if (!rec.child.pid) { procs.delete(pid); send('server:state', { id: pid, state: 'stopped' }); } });   // spawn failed (e.g. Java missing): 'close' may never fire
  rec.child.on('close', async code => {
    push(`[nexo] Server stopped (exit ${code})`);
    try { const f = await backupWorld(pid); if (f) push(`[nexo] World backed up: ${f}`); } catch (e) { push(`[nexo] Backup failed: ${e.message}`); }
    procs.delete(pid); send('server:state', { id: pid, state: 'stopped' });
  });
  return serverStatus(pid);
}

// tar.gz of the server world into servers/<id>/backups (newest 5 kept) - runs every time the server stops.
async function backupWorld(pid) {
  const d = srvDir(pid);
  if (!fs.existsSync(path.join(d, 'world', 'level.dat'))) return null;
  const out = path.join(d, 'backups');
  fs.mkdirSync(out, { recursive: true });
  const name = `world-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.tar.gz`;
  const t = spawn('tar', ['-czf', path.join(out, name), '-C', d, '--', 'world']);
  const [code] = await once(t, 'close');
  if (code !== 0) throw new Error('tar failed');
  const all = fs.readdirSync(out).filter(f => /^world-.*\.tar\.gz$/.test(f)).sort();
  for (const f of all.slice(0, Math.max(0, all.length - 5))) fs.rmSync(path.join(out, f), { force: true });
  return name;
}

function stopServer(pid) {
  const r = procs.get(pid);
  if (r && !r.child) { r.cancel = true; return true; }   // still downloading Java: abort before it spawns
  if (!r?.child) return false;
  r.state = 'stopping'; try { r.child.stdin.write('stop\n'); } catch { /* already closed */ }
  setTimeout(() => { if (procs.get(pid) === r) r.child.kill(); }, 20000).unref();
  return true;
}
function serverCommand(pid, cmd) {
  const r = procs.get(pid); if (!r?.child) throw new Error('Server is not running');
  const c = String(cmd || '').replace(/[\r\n]/g, ' ').trim(); if (!c) return false;
  r.child.stdin.write(c + '\n'); return true;
}
const serverLog = pid => procs.get(pid)?.lines.slice() || [];
const runningServers = () => procs.size;
function stopAllServers() {
  for (const id of [...procs.keys()]) stopServer(id);
  return new Promise(res => {
    const t = setInterval(() => { if (!procs.size) { clearInterval(t); res(); } }, 300);
    setTimeout(() => { clearInterval(t); res(); }, 25000).unref();
  });
}

module.exports = { backupServerWorld: backupWorld, serverStatus, installServer, importServerWorld: importWorld, setServerProps: setProps, startServer, stopServer, serverCommand, serverLog, stopAllServers, runningServers };
