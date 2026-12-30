// Skins and capes for offline accounts: stored per account, applied through a resource pack (default skin override,
// works in vanilla) and CustomSkinLoader local skins (shows skin + cape on modded profiles).
const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');
const { file, DATA, instDir } = require('./paths');
const { readJSON, writeJSON, UA } = require('./util');

const DIR = path.join(DATA, 'skins');
const META = () => file('skins.json');
const SKIN_PACK = 'NexoMC Skin.zip';
const NAMES = ['steve', 'alex', 'ari', 'efe', 'kai', 'makena', 'noor', 'sunny', 'zuri'];
const MCMETA = path.join(__dirname, '..', 'assets', 'menu-pack', 'pack.mcmeta');

function pngSize(buf) {
  if (buf.length < 24 || buf.readUInt32BE(0) !== 0x89504e47) throw new Error('Not a PNG file');
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
}
const mime = b => 'data:image/png;base64,' + b.toString('base64');
const okId = id => { if (!/^[\w-]{1,64}$/.test(String(id))) throw new Error('bad account id'); return id; };
const skinF = id => path.join(DIR, `${okId(id)}.png`);
const capeF = id => path.join(DIR, `${okId(id)}.cape.png`);
const read = f => { try { return fs.readFileSync(f); } catch { return null; } };

function getSkin(id) {
  const m = readJSON(META(), {})[id] || {};
  const s = read(skinF(id)), c = read(capeF(id));
  return { model: m.model || 'classic', skin: s ? mime(s) : null, cape: c ? mime(c) : null };
}

function save(id, patch) {
  const all = readJSON(META(), {});
  all[id] = { ...(all[id] || {}), ...patch };
  writeJSON(META(), all);
}

function checkSkin(buf) {
  const [w, h] = pngSize(buf);
  if (w !== 64 || (h !== 64 && h !== 32)) throw new Error(`Skin must be 64x64 or 64x32 (this is ${w}x${h})`);
}
function checkCape(buf) {
  const [w, h] = pngSize(buf);
  if (!((w === 64 && h === 32) || (w === 22 && h === 17) || (w % 64 === 0 && h === w / 2))) throw new Error(`Cape must be 64x32 or 22x17 (this is ${w}x${h})`);
}

function setSkinFile(id, src, model) {
  const buf = fs.readFileSync(src);
  checkSkin(buf);
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(skinF(id), buf);
  save(id, { model: model === 'slim' ? 'slim' : 'classic' });
  return getSkin(id);
}
function setCapeFile(id, src) {
  const buf = fs.readFileSync(src);
  checkCape(buf);
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(capeF(id), buf);
  return getSkin(id);
}
function setModel(id, model) { save(id, { model: model === 'slim' ? 'slim' : 'classic' }); return getSkin(id); }
function clearSkin(id, what) {
  if (what !== 'cape') fs.rmSync(skinF(id), { force: true });
  if (what !== 'skin') fs.rmSync(capeF(id), { force: true });
  return getSkin(id);
}

async function fetchBuf(url) {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

// Downloads the skin (and cape, if any) of a real Minecraft account by username.
async function lookupSkin(name) {
  name = String(name || '').trim();
  if (!/^\w{3,16}$/.test(name)) throw new Error('Enter a valid Minecraft username');
  const get = u => fetch(u, { headers: UA, signal: AbortSignal.timeout(15000) });
  const r = await get(`https://api.mojang.com/users/profiles/minecraft/${name}`);
  if (r.status === 404 || r.status === 204) throw new Error(`No Minecraft account called ${name}`);
  if (!r.ok) throw new Error('Mojang lookup failed: ' + r.status);
  const user = await r.json();
  const pr = await get(`https://sessionserver.mojang.com/session/minecraft/profile/${user.id}`);
  if (!pr.ok) throw new Error('Mojang lookup failed: ' + pr.status);
  const prof = await pr.json();
  const tex = JSON.parse(Buffer.from(prof.properties.find(p => p.name === 'textures').value, 'base64').toString()).textures || {};
  if (!tex.SKIN) throw new Error('That account has no custom skin');
  const host = u => { const x = new URL(u); if (x.protocol !== 'http:' && x.protocol !== 'https:' || !/(^|\.)minecraft\.net$/.test(x.hostname)) throw new Error('Unexpected texture host'); return u.replace(/^http:/, 'https:'); };
  const skin = await fetchBuf(host(tex.SKIN.url));
  checkSkin(skin);
  let cape = null;
  if (tex.CAPE) { try { cape = await fetchBuf(host(tex.CAPE.url)); checkCape(cape); } catch { cape = null; } }
  return { name: user.name || name, model: tex.SKIN.metadata?.model === 'slim' ? 'slim' : 'classic', skin, cape };
}

function setCapeBuf(id, buf) {
  checkCape(buf);
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(capeF(id), buf);
  return getSkin(id);
}

async function fetchByName(id, name) {
  const r = await lookupSkin(name);
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(skinF(id), r.skin);
  save(id, { model: r.model });
  if (r.cape) fs.writeFileSync(capeF(id), r.cape);
  return getSkin(id);
}

function pinFile() { return require('./theme').pinPack; }

// Called before every launch for the active account.
function applySkin(pid, account, loader, log = () => {}) {
  const dir = instDir(pid);
  const pack = path.join(dir, 'resourcepacks', SKIN_PACK);
  const s = account && account.offline ? read(skinF(account.id)) : null;
  if (!s) { fs.rmSync(pack, { force: true }); pinFile()(dir, SKIN_PACK, false); return false; }
  const slim = (readJSON(META(), {})[account.id] || {}).model === 'slim';
  const mt = f => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };
  const stamp = path.join(dir, 'resourcepacks', SKIN_PACK + '.sig');
  const sig = `${account.id}|${slim}|${mt(skinF(account.id))}|${mt(META())}|${mt(MCMETA)}`;
  let same = false;
  try { same = fs.existsSync(pack) && fs.readFileSync(stamp, 'utf8') === sig; } catch { /* rebuild */ }
  if (!same) {
  const z = new AdmZip();
  z.addFile('pack.mcmeta', read(MCMETA) || Buffer.from('{"pack":{"pack_format":75,"description":"NexoMC skin"}}'));
  for (const n of NAMES) for (const m of ['wide', 'slim']) z.addFile(`assets/minecraft/textures/entity/player/${m}/${n}.png`, s);
  z.addFile('assets/minecraft/textures/entity/steve.png', s);
  z.addFile('assets/minecraft/textures/entity/alex.png', s);
  fs.mkdirSync(path.dirname(pack), { recursive: true });
  z.writeZip(pack);
  try { fs.writeFileSync(stamp, sig); } catch { /* optional */ }
  }
  pinFile()(dir, SKIN_PACK, true);

  const local = path.join(dir, 'CustomSkinLoader', 'LocalSkin');
  fs.mkdirSync(path.join(local, 'skins'), { recursive: true });
  fs.writeFileSync(path.join(local, 'skins', `${account.name}.png`), s);
  const c = read(capeF(account.id));
  fs.mkdirSync(path.join(local, 'capes'), { recursive: true });
  if (c) fs.writeFileSync(path.join(local, 'capes', `${account.name}.png`), c); else fs.rmSync(path.join(local, 'capes', `${account.name}.png`), { force: true });
  log(`skin applied for ${account.name}${slim ? ' (slim)' : ''}${c ? ' + cape' : ''}`);
  return true;
}

// The CustomSkinLoader mod makes the skin/cape visible in modded profiles (installed on demand).
async function ensureSkinMod(p, log) {
  if (!['fabric', 'quilt', 'forge'].includes(p.loader)) return false;
  const mods = path.join(instDir(p.id), 'mods');
  try { if (fs.readdirSync(mods).some(f => /customskinloader/i.test(f))) return true; } catch { /* no mods yet */ }
  try { return await require('./content').installContent('customskinloader', 'mod', p, log); } catch (e) { log('skin loader: ' + e.message); return false; }
}

module.exports = { skinPath: skinF, capePath: capeF, getSkin, setSkinFile, setCapeFile, setModel, clearSkin, fetchByName, applySkin, ensureSkinMod, checkSkin, checkCape, lookupSkin, setCapeBuf };
