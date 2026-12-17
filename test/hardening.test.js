require('./helper');
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const { spawnSync } = require('child_process');
const { cleanSettings } = require('../src/core/settings');
const { saveProfiles, importProfile } = require('../src/core/profiles');
const { download, assertSafeArchive } = require('../src/core/util');
const { parseShareCode } = require('../src/core/share');
const zlib = require('zlib');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nexo-h-'));

test('settings: unknown / mistyped / unsafe values are dropped', () => {
  const s = cleanSettings({ accent: 'red', mode: 'evil', effects: 'yes', discordId: 'abc', lang: 'es', '__proto__x': 1, 'bad key': 1, nested: { a: 1 }, offlineMode: true });
  assert.deepStrictEqual(s, { lang: 'es', discordId: '', offlineMode: true });
});

test('saveProfiles rejects non-lists and empty results', () => {
  assert.throws(() => saveProfiles('nope'));
  assert.throws(() => saveProfiles([{ id: '../x' }]));
});

test('imported profile cannot carry a java path or dangerous JVM flags', () => {
  const p = importProfile({ javaPath: '/bin/sh', jvmArgs: '-javaagent:/tmp/x.jar -Xss2M', preLaunch: 'rm -rf ~' });
  assert.strictEqual(p.javaPath, ''); assert.strictEqual(p.jvmArgs, '-Xss2M'); assert.strictEqual(p.preLaunch, '');
});

test('share code round-trips and rejects junk', () => {
  const code = 'nexo1:' + zlib.deflateSync(Buffer.from(JSON.stringify({ n: 'Pack', mc: '1.21.1', l: 'fabric', r: 4, m: ['sodium', '../bad'] }))).toString('base64url');
  const { profile, mods } = parseShareCode(code);
  assert.strictEqual(profile.mc, '1.21.1'); assert.deepStrictEqual(mods, ['sodium']);
  assert.throws(() => parseShareCode('hello'));
});

test('assertSafeArchive refuses ../ entries and accepts normal ones', async () => {
  const d = tmp();
  const mk = (name, member) => {
    const py = `import tarfile,io,sys\nt=tarfile.open(sys.argv[1],'w:gz')\ni=tarfile.TarInfo(sys.argv[2]);i.size=1\nt.addfile(i,io.BytesIO(b'x'));t.close()`;
    const f = path.join(d, name); const r = spawnSync('python3', ['-c', py, f, member]); assert.strictEqual(r.status, 0, String(r.stderr)); return f;
  };
  await assert.rejects(assertSafeArchive(mk('bad.tar.gz', '../evil.txt')), /Unsafe/);
  await assert.rejects(assertSafeArchive(mk('abs.tar.gz', '/etc/evil.txt')), /Unsafe/);
  await assertSafeArchive(mk('ok.tar.gz', 'world/level.dat'));
});

test('download refuses files over the size cap and bad checksums', async () => {
  const srv = http.createServer((q, r) => { r.setHeader('content-length', q.url === '/big' ? 1e9 : 5); r.write('hello'); if (q.url !== '/big') r.end(); });
  await new Promise(r => srv.listen(0, r));
  const base = `http://127.0.0.1:${srv.address().port}`, d = tmp();
  try {
    await assert.rejects(download(base + '/big', path.join(d, 'a'), undefined, undefined, 1000), /too large/);
    await assert.rejects(download(base + '/ok', path.join(d, 'b'), undefined, { alg: 'sha256', hex: '0'.repeat(64) }), /checksum/);
    assert.ok(!fs.existsSync(path.join(d, 'b')) && !fs.existsSync(path.join(d, 'b.part')));
    await download(base + '/ok', path.join(d, 'c'));
    assert.strictEqual(fs.readFileSync(path.join(d, 'c'), 'utf8'), 'hello');
  } finally { srv.closeAllConnections?.(); srv.close(); }
});
