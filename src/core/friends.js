// Friends list + best-effort online status (matches names against server list ping player samples).
const { file } = require('./paths');
const { readJSON, writeJSON } = require('./util');
const { loadProfiles } = require('./profiles');
const { pingServer } = require('./servers');

const F = () => file('friends.json');
const read = () => readJSON(F(), []);
const valid = n => /^\w{3,16}$/.test(n || '');

function listFriends() { return read(); }
function addFriend(name) {
  name = String(name || '').trim();
  if (!valid(name)) throw new Error('Username must be 3-16 letters, numbers or _');
  const l = read();
  if (!l.some(f => f.name.toLowerCase() === name.toLowerCase())) l.push({ name });
  writeJSON(F(), l);
  return l;
}
function removeFriend(name) { const l = read().filter(f => f.name !== name); writeJSON(F(), l); return l; }

// -> [{ name, online:boolean, server?:address }]. Servers only report a sample of players, so "offline" can be wrong on busy servers.
async function friendStatus() {
  const friends = read();
  if (!friends.length) return [];
  const addrs = [...new Set(loadProfiles().flatMap(p => (p.servers || []).map(s => s.address)))].slice(0, 12);
  const seen = new Map();
  await Promise.all(addrs.map(async a => {
    const r = await pingServer(a).catch(() => null);
    for (const n of r?.sample || []) if (!seen.has(n.toLowerCase())) seen.set(n.toLowerCase(), a);
  }));
  return friends.map(f => ({ name: f.name, online: seen.has(f.name.toLowerCase()), server: seen.get(f.name.toLowerCase()) }));
}

module.exports = { listFriends, addFriend, removeFriend, friendStatus };
