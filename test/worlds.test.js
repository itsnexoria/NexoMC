require('./helper');
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const nbt = require('../src/core/nbt'); const { T } = nbt;
const { instDir } = require('../src/core/paths');

const mkWorld = (pid, name) => {
  const d = path.join(instDir(pid), 'saves', name); fs.mkdirSync(d, { recursive: true });
  const root = new Map([['Data', { type: T.COMPOUND, value: new Map([['LevelName', { type: T.STRING, value: name }], ['SpawnX', { type: T.INT, value: 5 }]]) }]]);
  fs.writeFileSync(path.join(d, 'level.dat'), nbt.write({ name: '', root }, { gzip: true }));
  fs.writeFileSync(path.join(d, 'session.lock'), 'x');
  return d;
};

test('world rename / duplicate / export / info', async () => {
  const w = require('../src/core/worlds');
  fs.rmSync(path.join(instDir('wt'), 'saves'), { recursive: true, force: true });
  mkWorld('wt', 'Alpha');
  assert.strictEqual(w.worldInfo('wt', 'Alpha').spawn.x, 5);
  assert.strictEqual(w.renameWorld('wt', 'Alpha', 'Beta'), 'Beta');
  assert.strictEqual(w.worldInfo('wt', 'Beta').levelName, 'Beta');
  assert.throws(() => w.renameWorld('wt', 'Beta', 'a/b'), /Name/);
  assert.throws(() => w.worldInfo('wt', '../x'), /Invalid|not found/);
  const copy = await w.duplicateWorld('wt', 'Beta');
  assert.strictEqual(copy, 'Beta copy');
  assert.ok(!fs.existsSync(path.join(instDir('wt'), 'saves', copy, 'session.lock')));
  assert.strictEqual(w.worldInfo('wt', copy).levelName, 'Beta copy');
  const out = path.join(instDir('wt'), 'out.zip');
  await w.exportWorld('wt', 'Beta', out);
  const names = new (require('adm-zip'))(out).getEntries().map(e => e.entryName);
  assert.ok(names.includes('Beta/level.dat'));
});

test('servers.dat write/read keeps order and extra fields', () => {
  const s = require('../src/core/servers');
  fs.mkdirSync(instDir('wt'), { recursive: true });
  s.writeServerDat('wt', [{ name: 'B', address: 'b.example' }, { name: 'A', address: 'a.example:25570' }]);
  assert.deepStrictEqual(s.listServerDat('wt').map(x => x.address), ['b.example', 'a.example:25570']);
  s.writeServerDat('wt', [{ name: 'A', address: 'a.example:25570' }]);
  assert.strictEqual(s.listServerDat('wt').length, 1);
  assert.throws(() => s.writeServerDat('wt', [{ name: 'x', address: '' }]), /address/);
});

test('local server world backup keeps the newest 5', async () => {
  const { backupServerWorld } = require('../src/core/localserver');
  const { DATA } = require('../src/core/paths');
  const d = path.join(DATA, 'servers', 'bk1');
  fs.rmSync(d, { recursive: true, force: true });
  assert.strictEqual(await backupServerWorld('bk1'), null);   // no world yet
  fs.mkdirSync(path.join(d, 'world'), { recursive: true });
  fs.writeFileSync(path.join(d, 'world', 'level.dat'), 'x');
  fs.mkdirSync(path.join(d, 'backups'), { recursive: true });
  for (let i = 1; i <= 6; i++) fs.writeFileSync(path.join(d, 'backups', `world-2020-01-0${i}T00-00-00.tar.gz`), 'old');
  const name = await backupServerWorld('bk1');
  assert.match(name, /^world-.*\.tar\.gz$/);
  const left = fs.readdirSync(path.join(d, 'backups'));
  assert.strictEqual(left.length, 5);
  assert.ok(left.includes(name));
});

test('datapacks: list, add, disable, enable, remove (level.dat lists)', () => {
  const dp = require('../src/core/datapacks');
  const AdmZip = require('adm-zip'), os = require('os');
  const pid = 'dpt';
  const wd = path.join(instDir(pid), 'saves', 'W'); fs.rmSync(path.join(instDir(pid), 'saves'), { recursive: true, force: true });
  fs.mkdirSync(wd, { recursive: true });
  fs.writeFileSync(path.join(wd, 'level.dat'), nbt.write({ name: '', root: new Map([['Data', { type: T.COMPOUND, value: new Map([['LevelName', { type: T.STRING, value: 'W' }]]) }]]) }, { gzip: true }));
  const z = new AdmZip(); z.addFile('pack.mcmeta', Buffer.from('{"pack":{"pack_format":48,"description":[{"text":"Cool "},{"text":"pack"}]}}'));
  const zf = path.join(os.tmpdir(), 'cool.zip'); z.writeZip(zf);
  const bad = path.join(os.tmpdir(), 'bad.zip'); new AdmZip().writeZip(bad);
  const r = dp.addDatapacks(pid, 'W', [zf, bad]);
  assert.deepStrictEqual(r.added, ['cool.zip']); assert.match(r.skipped[0], /not a datapack/);
  assert.strictEqual(r.list[0].description, 'Cool pack'); assert.strictEqual(r.list[0].enabled, true);
  assert.strictEqual(dp.toggleDatapack(pid, 'W', 'cool.zip', false)[0].enabled, false);
  assert.strictEqual(dp.listDatapacks(pid, 'W')[0].known, true);
  assert.strictEqual(dp.toggleDatapack(pid, 'W', 'cool.zip', true)[0].enabled, true);
  assert.throws(() => dp.toggleDatapack(pid, 'W', '../level.dat', false), /Bad file name/);
  assert.deepStrictEqual(dp.removeDatapack(pid, 'W', 'cool.zip'), []);
});
