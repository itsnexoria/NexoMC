const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { shell } = require('electron');
const { file, instDir } = require('./paths');
const { readJSON, writeJSON } = require('./util');

const newProfile = () => ({
  id: crypto.randomUUID(), name: 'Fabric 1.21.11', mc: '1.21.11', loader: 'fabric',
  ramGB: Math.min(8, Math.max(2, Math.floor(os.totalmem() / 2 ** 30 / 2))),
  gc: 'g1', loaderVersion: '', color: '', menuTheme: true, jvmArgs: '', javaPath: '', width: 1280, height: 720, fullscreen: false,
  perfMods: true, optimizedOptions: true, autoTune: true, autoRam: false, autoConflicts: true, autoBackup: true, server: '', servers: []
});

function loadProfiles() {
  const p = readJSON(file('profiles.json'), null);
  if (Array.isArray(p) && p.length) return p.map(x => ({ ...newProfile(), ...x }));
  const d = [newProfile()];
  try { if (fs.existsSync(file('profiles.json'))) fs.copyFileSync(file('profiles.json'), file('profiles.json').replace(/\.json$/, `.corrupt-${Date.now()}.json`)); } catch { /* keep going */ }
  writeJSON(file('profiles.json'), d);
  return d;
}

const LOADERS = ['vanilla', 'fabric', 'quilt', 'forge'];
const VER = /^[\w.+-]{1,64}$/;
function validProfile(p) {
  if (!p || typeof p !== 'object' || !/^[\w-]+$/.test(String(p.id))) return null;
  const d = newProfile();
  const q = { ...p, id: String(p.id) };
  q.name = String(q.name || d.name).slice(0, 60);
  if (!VER.test(String(q.mc)) || /^\.+$/.test(q.mc)) q.mc = d.mc;
  if (!LOADERS.includes(q.loader)) q.loader = d.loader;
  if (q.loaderVersion && !VER.test(String(q.loaderVersion))) q.loaderVersion = '';
  q.ramGB = Math.max(1, Math.min(64, +q.ramGB || 4));
  if (typeof q.jvmArgs !== 'string') q.jvmArgs = '';
  if (typeof q.javaPath !== 'string') q.javaPath = '';
  return q;
}
function saveProfiles(list) {
  const clean = (Array.isArray(list) ? list : []).map(validProfile).filter(Boolean);
  if (!clean.length) throw new Error('Refusing to save an empty or invalid profile list');
  writeJSON(file('profiles.json'), clean);
  return clean;
}

function getProfile(id) {
  const p = loadProfiles().find(x => x.id === id);
  if (!p) throw new Error('Profile not found');
  return p;
}

function openFolder(id) {
  const d = instDir(id);
  fs.mkdirSync(d, { recursive: true });
  return shell.openPath(d);
}

async function cloneProfile(id) {
  const src = getProfile(id);
  const p = { ...src, id: crypto.randomUUID(), name: src.name + ' copy' };
  if (fs.existsSync(instDir(id))) await fs.promises.cp(instDir(id), instDir(p.id), { recursive: true });   // async: a big instance must not freeze the window
  return p;
}

// Keeps only JVM flags that cannot load code or run commands.
function safeJvmArgs(s) {
  const bad = /^-(javaagent|agentlib|agentpath|Xbootclasspath|Xrun|Djava\.system\.class\.loader|Djava\.library\.path|Djdk\.module\.|XX:OnError|XX:OnOutOfMemoryError|XX:Flight|XX:\+?UnlockDiagnostic|XX:Abort|XX:VMOptionsFile|XX:Flags|XX:ErrorFile|XX:LogFile|XX:\+?StartAttachListener|XX:\+?EnableDynamicAgentLoading|Dcom\.sun\.management|Djdk\.attach|Djava\.rmi|Djava\.security|Djavax\.net|Djava\.io\.tmpdir|Duser\.(home|dir))/i;
  const out = [];
  for (const a of String(s || '').split(/\s+/).filter(Boolean)) {
    if (!/^-[\w:.+=\/-]{1,120}$/.test(a)) break;   // anything shell-like ends the list
    if (!bad.test(a)) out.push(a);
  }
  return out.join(' ').slice(0, 1000);
}
const IMG = /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+\/=]+$/;
function importProfile(obj) {
  obj = obj && typeof obj === 'object' ? obj : {};
  const p = { ...newProfile(), ...obj, id: crypto.randomUUID() };
  p.ramGB = Math.max(1, Math.min(64, +p.ramGB || 4));
  p.javaPath = '';   // a shared profile must not be able to run code
  p.jvmArgs = safeJvmArgs(obj.jvmArgs);
  p.preLaunch = ''; p.postExit = '';
  for (const k of ['icon', 'cover']) p[k] = typeof obj[k] === 'string' && obj[k].length < 3_000_000 && IMG.test(obj[k]) ? obj[k] : '';
  p.accent = typeof obj.accent === 'string' && /^#[0-9a-fA-F]{6}$/.test(obj.accent) ? obj.accent : '';
  p.notes = String(obj.notes || '').slice(0, 4000);
  p.name = String(p.name || 'Imported profile').slice(0, 60);
  const d = newProfile();
  if (!/^[\w.+-]{1,64}$/.test(String(p.mc)) || /^\.+$/.test(p.mc)) p.mc = d.mc;
  if (!['vanilla', 'fabric', 'quilt', 'forge'].includes(p.loader)) p.loader = d.loader;
  if (p.loaderVersion && !/^[\w.+-]{1,64}$/.test(String(p.loaderVersion))) p.loaderVersion = '';
  p.server = /^[\w.\-:[\]]{0,255}$/.test(String(p.server || '')) ? String(p.server || '') : '';
  p.servers = (Array.isArray(obj.servers) ? obj.servers : []).filter(s => s && /^[\w.\-:[\]]{1,255}$/.test(String(s.address))).slice(0, 30).map(s => ({ ...s, name: String(s.name || s.address).slice(0, 64), address: String(s.address) }));
  return p;
}

// A copy of the profile that is safe to share: no paths, commands, notes, id or per-server account names.
function sanitizeForExport(p) {
  const { id, javaPath, preLaunch, postExit, notes, ...rest } = p;
  rest.servers = (rest.servers || []).map(({ as, ...s }) => s);
  return rest;
}
module.exports = { sanitizeForExport, safeJvmArgs, newProfile, loadProfiles, saveProfiles, getProfile, openFolder, cloneProfile, importProfile };

// Removes a profile (and optionally its game files). Always leaves at least one profile.
function deleteProfile(id, withFiles) {
  if (!/^[\w-]+$/.test(id)) throw new Error('bad profile id');
  let list = loadProfiles().filter(p => p.id !== id);
  if (withFiles) {
    if (require('./launch').isRunning()) throw new Error('Close Minecraft before deleting game files');
    if (require('./localserver').serverStatus(id).state !== 'stopped') throw new Error('Stop the local server first');
  }
  if (withFiles) { fs.rmSync(instDir(id), { recursive: true, force: true }); fs.rmSync(path.join(require('./paths').DATA, 'servers', id), { recursive: true, force: true }); }
  if (!list.length) list = [newProfile()];
  writeJSON(file('profiles.json'), list);
  return list;
}
module.exports.deleteProfile = deleteProfile;
