require('./helper');
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');

test('every named import from a local module is exported by it', () => {
  const src = path.join(__dirname, '..', 'src', 'core');
  const core = require('../src/core'); assert.ok(core);
  for (const f of fs.readdirSync(src).filter(f => f.endsWith('.js'))) {
    for (const m of fs.readFileSync(path.join(src, f), 'utf8').matchAll(/^const \{([^}]+)\} = require\('\.\/(\w+)'\)/gm)) {
      const mod = require('../src/core/' + m[2]);
      for (const n of m[1].split(',').map(x => x.split(':')[0].trim()).filter(Boolean)) assert.notStrictEqual(mod[n], undefined, `${f}: ${m[2]}.${n}`);
    }
  }
});

test('skin library stores a skin file', () => {
  const core = require('../src/core');
  const png = Buffer.alloc(24); png.writeUInt32BE(0x89504e47, 0); png.writeUInt32BE(64, 16); png.writeUInt32BE(64, 20);
  const f = path.join(require('os').tmpdir(), `nexo-skin-${process.pid}.png`);
  fs.writeFileSync(f, png);
  const list = core.addLibraryFile(f, 'x', 'slim');
  assert.strictEqual(list.at(-1).model, 'slim');
  fs.rmSync(f);
});

test('download rejects instead of crashing when the disk write fails', async () => {
  const { download } = require('../src/core/util');
  const real = global.fetch, open = fs.createWriteStream;
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'nexo-dl-'));
  global.fetch = async () => new Response('hello');
  fs.createWriteStream = () => open(path.join(dir, 'missing', 'x'));
  try { await assert.rejects(download('https://example.invalid/a', path.join(dir, 'a'))); }
  finally { global.fetch = real; fs.createWriteStream = open; fs.rmSync(dir, { recursive: true, force: true }); }
});

test('restoring right after a backup brings the old world back', async () => {
  const core = require('../src/core'), { instDir } = require('../src/core/paths');
  const p = core.loadProfiles()[0], w = path.join(instDir(p.id), 'saves', 'W');
  fs.mkdirSync(w, { recursive: true });
  const level = path.join(w, 'level.dat');
  fs.writeFileSync(level, 'one');
  const f = await core.backupWorld(p.id, 'W');
  fs.writeFileSync(level, 'two');
  await core.restoreBackup(p.id, f);
  assert.strictEqual(fs.readFileSync(level, 'utf8'), 'one');
  assert.deepStrictEqual(fs.readdirSync(path.dirname(w)), ['W']);
});

test('server monitor records a sample for saved servers', async () => {
  const core = require('../src/core');
  const list = core.loadProfiles();
  fs.rmSync(require('../src/core/paths').file('serverhist.json'), { force: true });   // the test data dir persists between runs
  list[0].server = '127.0.0.1:1';
  core.saveProfiles(list);
  assert.ok(await core.monitorServers() >= 1);
  assert.strictEqual(core.serverHistory('127.0.0.1:1').summary.count, 1);
});
