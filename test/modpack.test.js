require('./helper');
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path');
const AdmZip = require('adm-zip');

test('mrpack install: overrides extracted, zip-slip and unsafe paths ignored/rejected', async () => {
  const { installMrpack } = require('../src/core/modpacks');
  const idx = { formatVersion: 1, game: 'minecraft', name: 'T', dependencies: { minecraft: '1.20.1', 'fabric-loader': '0.15.0' }, files: [] };
  const z = new AdmZip();
  z.addFile('modrinth.index.json', Buffer.from(JSON.stringify(idx)));
  z.addFile('overrides/config/a.toml', Buffer.from('x=1'));
  z.addFile('overrides/../../escape.txt', Buffer.from('bad'));
  const f = path.join(os.tmpdir(), 'nexo-t.mrpack'); z.writeZip(f);
  const events = [];
  const p = await installMrpack(f, (ch, d) => events.push(ch));
  const dir = require('../src/core/paths').instDir(p.id);
  assert.ok(fs.existsSync(path.join(dir, 'config', 'a.toml')));
  assert.ok(!fs.existsSync(path.join(dir, '..', '..', 'escape.txt')));
  assert.strictEqual(p.loader, 'fabric');

  idx.files = [{ path: '../../evil.jar', downloads: ['https://cdn.modrinth.com/x.jar'], hashes: {} }];
  const z2 = new AdmZip(); z2.addFile('modrinth.index.json', Buffer.from(JSON.stringify(idx)));
  const f2 = path.join(os.tmpdir(), 'nexo-t2.mrpack'); z2.writeZip(f2);
  await assert.rejects(installMrpack(f2, () => {}), /Unsafe path/);
});
