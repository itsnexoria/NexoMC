require('./helper');
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const { instDir, file } = require('../src/core/paths');

test('javaMajor copes with pre-release ids', () => {
  const { javaMajor } = require('../src/core/java');
  assert.strictEqual(javaMajor('1.21-pre1'), 21);
  assert.strictEqual(javaMajor('1.20.5-rc1'), 21);
  assert.strictEqual(javaMajor('1.20.4'), 17);
  assert.strictEqual(javaMajor('1.16.5'), 8);
});

test('storage manager refuses path pieces', () => {
  const m = require('../src/core/manage');
  assert.throws(() => m.removeVersion('..'), /bad version/);
  assert.throws(() => m.removeVersion('.'), /bad version/);
  assert.throws(() => m.removeJava('abc'), /bad version/);
});

test('world backup refuses "." and ".."', () => {
  const { backupWorld } = require('../src/core/library');
  fs.mkdirSync(path.join(instDir('wt'), 'saves'), { recursive: true });   // '..' of saves/ exists: the old code happily tarred the whole instance
  assert.throws(() => backupWorld('wt', '..'), /not found/i);
  assert.throws(() => backupWorld('wt', ''), /not found/i);
});

test('a corrupt profiles.json is kept as a backup before it is replaced', () => {
  const f = file('profiles.json'), saved = fs.existsSync(f) ? fs.readFileSync(f) : null;
  try {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    for (const n of fs.readdirSync(path.dirname(f))) if (/^profiles\.corrupt-/.test(n)) fs.rmSync(path.join(path.dirname(f), n));
    fs.writeFileSync(f, '{ not json');
    const list = require('../src/core/profiles').loadProfiles();
    assert.strictEqual(list.length, 1);
    assert.ok(fs.readdirSync(path.dirname(f)).some(n => /^profiles\.corrupt-\d+\.json$/.test(n)));
    for (const n of fs.readdirSync(path.dirname(f))) if (/^profiles\.corrupt-/.test(n)) fs.rmSync(path.join(path.dirname(f), n));
  } finally { if (saved) fs.writeFileSync(f, saved); else fs.rmSync(f, { force: true }); }
});

test('server ping rejects bad ports and multi-colon addresses without throwing', async () => {
  const { pingServer } = require('../src/core/servers');
  assert.deepStrictEqual(await pingServer('example.com:99999'), { online: false });
  assert.deepStrictEqual(await pingServer('a:b:c'), { online: false });
});

test('installing a mod: a failed download keeps the old version; Update all skips pinned mods', async () => {
  const profiles = file('profiles.json'), saved = fs.existsSync(profiles) ? fs.readFileSync(profiles) : null;
  const realFetch = global.fetch;
  const { newProfile, saveProfiles } = require('../src/core/profiles');
  const { updateAll } = require('../src/core/content');
  const { setModMeta } = require('../src/core/modmeta');
  const pid = 'ct-fix', mods = path.join(instDir(pid), 'mods');
  try {
    saveProfiles([{ ...newProfile(), id: pid, mc: '1.21', loader: 'fabric' }]);
    fs.rmSync(instDir(pid), { recursive: true, force: true });
    fs.mkdirSync(mods, { recursive: true });
    fs.writeFileSync(path.join(mods, 'old.jar'), 'old');
    fs.writeFileSync(path.join(mods, 'pinned.jar'), 'pinned');
    fs.writeFileSync(path.join(instDir(pid), 'nexo-manifest.json'), JSON.stringify({ projA: { file: 'old.jar', type: 'mod' }, projB: { file: 'pinned.jar', type: 'mod' } }));
    setModMeta(pid, 'pinned.jar', { pin: true });
    const asked = [];
    global.fetch = async url => {
      asked.push(String(url));
      const ok = body => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body, text: async () => '', body });
      if (/\/version\?/.test(url)) return ok([{ version_type: 'release', project_id: 'projA', files: [{ primary: true, filename: 'new.jar', url: 'https://cdn.modrinth.com/new.jar', hashes: { sha512: 'f'.repeat(128) } }], dependencies: [] }]);
      return { ...ok((async function* () { yield Buffer.from('corrupted bytes'); })()), json: async () => { throw new Error('not json'); } };
    };
    const logs = [];
    await updateAll(pid, m => logs.push(m));
    assert.ok(fs.existsSync(path.join(mods, 'old.jar')), 'old mod must survive a failed download');
    assert.ok(!fs.existsSync(path.join(mods, 'new.jar')), 'a mismatching download is discarded');
    assert.ok(fs.existsSync(path.join(mods, 'pinned.jar')));
    assert.ok(!asked.some(u => /projB/.test(u)), 'pinned mod is not even looked up');
    assert.ok(logs.some(l => /pinned/.test(l)));
  } finally {
    global.fetch = realFetch;
    if (saved) fs.writeFileSync(profiles, saved); else fs.rmSync(profiles, { force: true });
    fs.rmSync(instDir(pid), { recursive: true, force: true });
  }
});
