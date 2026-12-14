const test = require('node:test'), assert = require('node:assert');
require('./helper');
const fs = require('fs'), path = require('path');
const { instDir } = require('../src/core/paths');

test('liveHint recognises fatal log lines', () => {
  const { liveHint } = require('../src/core/doctor');
  assert.match(liveHint('java.lang.OutOfMemoryError: Java heap space').title, /memory/i);
  assert.equal(liveHint('[Render thread/INFO]: Reloading ResourceManager'), null);
});

test('sanitizeForExport removes personal data', () => {
  const { sanitizeForExport } = require('../src/core/profiles');
  const r = sanitizeForExport({ id: 'x', name: 'a', javaPath: 'C:\\me', preLaunch: 'x', notes: 'secret', servers: [{ address: 'a.b', as: 'Me' }] });
  assert.deepEqual(Object.keys(r).sort(), ['name', 'servers']);
  assert.equal(r.servers[0].as, undefined);
});

test('mod snapshot + restore', () => {
  const b = require('../src/core/backups');
  const m = path.join(instDir('snaptest'), 'mods');
  fs.mkdirSync(m, { recursive: true });
  fs.writeFileSync(path.join(m, 'a.jar'), 'one');
  assert.ok(b.snapshotMods('snaptest'));
  fs.writeFileSync(path.join(m, 'a.jar'), 'two');
  fs.writeFileSync(path.join(m, 'b.jar'), 'new');
  const snap = b.listModSnapshots('snaptest')[0].file;
  b.restoreModSnapshot('snaptest', snap);
  assert.equal(fs.readFileSync(path.join(m, 'a.jar'), 'utf8'), 'one');
  assert.ok(!fs.existsSync(path.join(m, 'b.jar')));
  assert.throws(() => b.restoreModSnapshot('snaptest', '../x.zip'), /not found/i);
});

test('offline mode serves cached JSON from disk', async () => {
  const util = require('../src/core/util');
  const s = require('../src/core/settings');
  const real = global.fetch;
  global.fetch = async () => ({ ok: true, json: async () => ({ hi: 1 }) });
  assert.deepEqual(await util.getJSON('https://x.test/a', 0), { hi: 1 });
  global.fetch = async () => { throw new Error('offline'); };
  s.saveSettings({ ...s.getSettings(), offlineMode: true });
  assert.deepEqual(await util.getJSON('https://x.test/a', 0), { hi: 1 });
  await assert.rejects(util.getJSON('https://x.test/never', 0), /not cached/);
  s.saveSettings({ ...s.getSettings(), offlineMode: false });
  global.fetch = real;
});
