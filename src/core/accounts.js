const crypto = require('crypto');
const { safeStorage } = require('electron');
const msAuth = () => require('msmc').Auth;
const { file } = require('./paths');
const { readJSON, writeJSON } = require('./util');

let acc = readJSON(file('accounts.json'), { list: [], active: null });
const memTokens = new Map();
const persist = () => writeJSON(file('accounts.json'), acc);

const listAccounts = () => ({
  list: acc.list.map(({ id, name, offline }) => ({ id, name, offline })),
  active: acc.active,
  secureStorage: safeStorage.isEncryptionAvailable()
});

function saveToken(id, token) {
  memTokens.set(id, token);
  const a = acc.list.find(x => x.id === id);
  if (a && safeStorage.isEncryptionAvailable()) a.token = safeStorage.encryptString(token).toString('base64');
}
function loadToken(id) {
  if (memTokens.has(id)) return memTokens.get(id);
  const a = acc.list.find(x => x.id === id);
  if (a && a.token && safeStorage.isEncryptionAvailable()) { try { return safeStorage.decryptString(Buffer.from(a.token, 'base64')); } catch { return null; } }
  return null;
}

async function login() {
  const xbox = await new (msAuth())('select_account').launch('electron');
  const mc = await xbox.getMinecraft();
  const { id, name } = mc.profile;
  if (!acc.list.find(x => x.id === id)) acc.list.push({ id, name });
  acc.list.find(x => x.id === id).name = name;
  saveToken(id, xbox.save());
  acc.active = id;
  persist();
  return listAccounts();
}

// Same UUID algorithm Minecraft uses for offline-mode players.
function offlineUUID(name) {
  const d = crypto.createHash('md5').update('OfflinePlayer:' + name).digest();
  d[6] = (d[6] & 0x0f) | 0x30;
  d[8] = (d[8] & 0x3f) | 0x80;
  return d.toString('hex');
}

function addOffline(name) {
  name = String(name || '').trim();
  if (!/^\w{3,16}$/.test(name)) throw new Error('Name must be 3-16 letters, numbers or _');
  const id = offlineUUID(name);
  if (!acc.list.find(x => x.id === id)) acc.list.push({ id, name, offline: true });
  acc.active = id;
  persist();
  return listAccounts();
}

function selectAccount(id) {
  if (acc.list.find(x => x.id === id)) { acc.active = id; persist(); }
  return listAccounts();
}

function removeAccount(id) {
  acc.list = acc.list.filter(x => x.id !== id);
  memTokens.delete(id);
  if (acc.active === id) acc.active = acc.list[0]?.id || null;
  persist();
  return listAccounts();
}

// Auth + account record for a one-off offline name (used by per-server "join as").
function offlineAs(name) {
  if (!/^\w{3,16}$/.test(name || '')) throw new Error('Offline username must be 3-16 letters, numbers or _');
  const id = offlineUUID(name), t = crypto.randomUUID().replace(/-/g, '');
  return { account: { id, name, offline: true }, auth: { access_token: t, client_token: t, uuid: id, name, user_properties: '{}', meta: { type: 'mojang', demo: false } } };
}

async function getAuth(id = acc.active) {
  const a = acc.list.find(x => x.id === id);
  if (!a) throw new Error('Add an account first');
  if (a.offline) {
    const t = crypto.randomUUID().replace(/-/g, '');
    return { access_token: t, client_token: t, uuid: a.id, name: a.name, user_properties: '{}', meta: { type: 'mojang', demo: false } };
  }
  const token = loadToken(a.id);
  if (!token) throw new Error('Session expired - add your account again');
  const xbox = await new (msAuth())('select_account').refresh(token);
  const mc = await xbox.getMinecraft();
  saveToken(a.id, xbox.save());
  persist();
  return mc.mclc();
}

module.exports = { offlineAs, listAccounts, login, addOffline, selectAccount, removeAccount, getAuth };
