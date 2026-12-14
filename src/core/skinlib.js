// Skin library (saved skins, reusable on any account) and Microsoft account skin / cape management.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DATA, file } = require('./paths');
const { readJSON, writeJSON, UA } = require('./util');
const { checkSkin, checkCape, skinPath, capePath, lookupSkin, setSkinFile, setCapeBuf } = require('./skins');
const { getAuth, listAccounts } = require('./accounts');

const DIR = path.join(DATA, 'skins', 'library');
const META = () => file('skinlib.json');
const MS = 'https://api.minecraftservices.com/minecraft/profile';
const png = f => { try { return fs.readFileSync(f); } catch { return null; } };
const uri = b => 'data:image/png;base64,' + b.toString('base64');
const model = m => (m === 'slim' ? 'slim' : 'classic');
const cleanName = n => String(n || '').replace(/[\r\n]/g, ' ').trim().slice(0, 40) || 'Skin';

function listLibrary() {
  return readJSON(META(), []).map(e => ({ ...e, skin: (b => (b ? uri(b) : null))(png(path.join(DIR, e.id + '.png'))) })).filter(e => e.skin);
}

function addBuf(buf, name, m) {
  checkSkin(buf);
  const id = crypto.randomUUID();
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(path.join(DIR, id + '.png'), buf);
  writeJSON(META(), [...readJSON(META(), []), { id, name: cleanName(name), model: model(m), added: Date.now() }]);
  return id;
}

function addLibraryFile(src, name, m) { addBuf(fs.readFileSync(src), name || path.basename(src, path.extname(src)), m); return listLibrary(); }
async function addLibraryFromName(name) { const r = await lookupSkin(name); addBuf(r.skin, r.name, r.model); return listLibrary(); }

async function addLibraryFromAccount(acctId, name) {
  const a = account(acctId);
  if (a.offline) {
    const b = png(skinPath(a.id)); if (!b) throw new Error('This account has no custom skin yet');
    addBuf(b, name || a.name, require('./skins').getSkin(a.id).model);
  } else {
    const cur = await msGet(a.id); if (!cur.skinBuf) throw new Error('Could not read your current skin');
    addBuf(cur.skinBuf, name || a.name, cur.model);
  }
  return listLibrary();
}

function renameLibrary(id, name) {
  writeJSON(META(), readJSON(META(), []).map(e => (e.id === id ? { ...e, name: cleanName(name) } : e)));
  return listLibrary();
}
function removeLibrary(id) {
  if (!/^[\w-]+$/.test(id)) throw new Error('bad id');
  fs.rmSync(path.join(DIR, id + '.png'), { force: true });
  writeJSON(META(), readJSON(META(), []).filter(e => e.id !== id));
  return listLibrary();
}

function account(id) {
  const { list, active } = listAccounts();
  const a = list.find(x => x.id === id);
  if (!a) throw new Error('Account not found');
  if (!a.offline && active !== id) throw new Error('Select this Microsoft account first');
  return a;
}

// Applies a saved skin to the account: offline accounts store it locally, Microsoft accounts upload it to Mojang.
async function applyLibrary(acctId, libId) {
  const e = readJSON(META(), []).find(x => x.id === libId);
  const buf = e && png(path.join(DIR, libId + '.png'));
  if (!buf) throw new Error('Skin not found in the library');
  const a = account(acctId);
  if (a.offline) { setSkinFile(a.id, path.join(DIR, libId + '.png'), e.model); return { offline: true, ...require('./skins').getSkin(a.id) }; }
  await msUpload(a.id, buf, e.model);
  return msGet(a.id).then(strip);
}

// ---------- cape library (offline accounts) ----------
const CDIR = path.join(DATA, 'skins', 'capelib');
const CMETA = () => file('capelib.json');
function listCapes() {
  return readJSON(CMETA(), []).map(e => ({ ...e, cape: (b => (b ? uri(b) : null))(png(path.join(CDIR, e.id + '.png'))) })).filter(e => e.cape);
}
function addCapeBuf(buf, name) {
  checkCape(buf);
  const id = crypto.randomUUID();
  fs.mkdirSync(CDIR, { recursive: true });
  fs.writeFileSync(path.join(CDIR, id + '.png'), buf);
  writeJSON(CMETA(), [...readJSON(CMETA(), []), { id, name: cleanName(name || 'Cape'), added: Date.now() }]);
}
function addCapeFile(src, name) { addCapeBuf(fs.readFileSync(src), name || path.basename(src, path.extname(src))); return listCapes(); }
async function addCapeFromName(name) {
  const r = await lookupSkin(name);
  if (!r.cape) throw new Error(`${r.name} has no cape`);
  addCapeBuf(r.cape, r.name + ' cape'); return listCapes();
}
function addCapeFromAccount(acctId) {
  const a = account(acctId);
  const b = png(capePath(a.id));
  if (!b) throw new Error('This account has no cape set');
  addCapeBuf(b, a.name + ' cape'); return listCapes();
}
function renameCape(id, name) { writeJSON(CMETA(), readJSON(CMETA(), []).map(e => (e.id === id ? { ...e, name: cleanName(name) } : e))); return listCapes(); }
function removeCape(id) {
  if (!/^[\w-]+$/.test(id)) throw new Error('bad id');
  fs.rmSync(path.join(CDIR, id + '.png'), { force: true });
  writeJSON(CMETA(), readJSON(CMETA(), []).filter(e => e.id !== id));
  return listCapes();
}
function applyCape(acctId, id) {
  const a = account(acctId);
  if (!a.offline) throw new Error('Microsoft accounts pick capes they own');
  const b = png(path.join(CDIR, String(id).replace(/[^\w-]/g, '') + '.png'));
  if (!b) throw new Error('Cape not found in the library');
  return setCapeBuf(a.id, b);
}

// ---------- Microsoft account ----------
async function ms(acctId, p, init = {}) {
  account(acctId);
  const tok = (await getAuth()).access_token;
  const r = await fetch(MS + p, { ...init, signal: AbortSignal.timeout(25000), headers: { ...UA, Authorization: 'Bearer ' + tok, ...(init.headers || {}) } });
  if (r.status === 401) throw new Error('Session expired - add your Microsoft account again');
  if (r.status === 429) throw new Error('Mojang is rate limiting skin changes - wait a minute and retry');
  if (!r.ok) throw new Error(`Mojang returned ${r.status}${r.status === 400 ? ' (skin rejected)' : ''}`);
  return r.status === 204 ? null : r.json().catch(() => null);
}

async function tex(url) {
  const u = new URL(url);
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('bad texture url');
  if (!/(^|\.)minecraft\.net$/.test(u.hostname)) throw new Error('Unexpected texture host');
  u.protocol = 'https:';
  const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('texture ' + r.status);
  return Buffer.from(await r.arrayBuffer());
}

const strip = ({ skinBuf, ...rest }) => rest;
async function msGet(acctId) {
  const prof = await ms(acctId, '');
  const skin = (prof.skins || []).find(s => s.state === 'ACTIVE');
  const capes = prof.capes || [];
  const cape = capes.find(c => c.state === 'ACTIVE');
  const skinBuf = skin ? await tex(skin.url).catch(() => null) : null;
  const capeBuf = cape ? await tex(cape.url).catch(() => null) : null;
  return {
    microsoft: true, model: skin?.variant === 'SLIM' ? 'slim' : 'classic', skin: skinBuf ? uri(skinBuf) : null, skinBuf, cape: capeBuf ? uri(capeBuf) : null,
    capes: capes.map(c => ({ id: c.id, name: c.alias || 'Cape', active: c.state === 'ACTIVE' }))
  };
}
const msState = async id => strip(await msGet(id));

async function msUpload(acctId, buf, m) {
  checkSkin(buf);
  const fd = new FormData();
  fd.append('variant', model(m));
  fd.append('file', new Blob([buf], { type: 'image/png' }), 'skin.png');
  await ms(acctId, '/skins', { method: 'POST', body: fd });
}
async function msUploadFile(acctId, src, m) { await msUpload(acctId, fs.readFileSync(src), m); return msState(acctId); }
async function msReset(acctId) { await ms(acctId, '/skins/active', { method: 'DELETE' }); return msState(acctId); }
async function msCape(acctId, capeId) {
  if (capeId) await ms(acctId, '/capes/active', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ capeId }) });
  else await ms(acctId, '/capes/active', { method: 'DELETE' });
  return msState(acctId);
}

module.exports = {
  listCapes, addCapeFile, addCapeFromName, addCapeFromAccount, renameCape, removeCape, applyCape,
  listLibrary, addLibraryFile, addLibraryFromName, addLibraryFromAccount, renameLibrary, removeLibrary, applyLibrary,
  msGetSkin: msState, msUploadFile, msReset, msCape
};
