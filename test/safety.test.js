require('./helper');
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const { instDir } = require('../src/core/paths');

test('removeContent refuses "." and ".." (would wipe the instance)', () => {
  const { removeContent } = require('../src/core/content');
  const mods = path.join(instDir('safe1'), 'mods'); fs.mkdirSync(mods, { recursive: true });
  fs.writeFileSync(path.join(mods, 'a.jar'), 'x');
  for (const bad of ['..', '.', '', '../..']) assert.throws(() => removeContent('safe1', 'mod', bad), /bad file/);
  assert.ok(fs.existsSync(path.join(mods, 'a.jar')));
  removeContent('safe1', 'mod', 'a.jar');
  assert.ok(!fs.existsSync(path.join(mods, 'a.jar')));
});

test('skin files reject path-like account ids', () => {
  const { skinPath, capePath } = require('../src/core/skins');
  for (const bad of ['../x', 'a/b', '', 'x'.repeat(80)]) { assert.throws(() => skinPath(bad)); assert.throws(() => capePath(bad)); }
  assert.match(skinPath('abc-123'), /abc-123\.png$/);
});

test('local server properties: port range is validated', () => {
  const { setServerProps } = require('../src/core/localserver');
  assert.throws(() => setServerProps('safe1', { port: 80 }), /Port/);
});

test('log redaction hides tokens', () => {
  const { redact } = require('../src/core/logs');
  const t = 'java --accessToken eyJhbGciOiJIUzI1NiJ9.abcdefghijklmnop.qrstuvwxyz1234 --username Bob';
  const r = redact(t);
  assert.ok(!r.includes('eyJhbGci') && r.includes('--username Bob'));
});

test('loader versions cannot carry path pieces', async () => {
  const { resolveLoader } = require('../src/core/loaders');
  await assert.rejects(resolveLoader('1.20.1', 'forge', '../../evil'), /Invalid loader version/);
  await assert.rejects(resolveLoader('../x', 'fabric'), /Invalid Minecraft version/);
});

test('jarKind prefers the profile loader for multi-loader jars', () => {
  const AdmZip = require('adm-zip'), os = require('os');
  const z = new AdmZip(); z.addFile('fabric.mod.json', Buffer.from('{}')); z.addFile('META-INF/mods.toml', Buffer.from(''));
  const f = path.join(os.tmpdir(), 'nexo-multi.jar'); z.writeZip(f);
  const { jarKind, compatible } = require('../src/core/jar');
  assert.strictEqual(jarKind(f), 'fabric');
  assert.strictEqual(jarKind(f, 'forge'), 'forge');
  assert.ok(compatible(jarKind(f, 'forge'), 'forge'));
});

test('imported profiles only keep embedded images and plain hex accents', () => {
  const { importProfile } = require('../src/core/profiles');
  const bad = importProfile({ name: 'x', icon: 'https://evil.example/a.png', cover: 'data:image/png;base64,AAAA");background:url(//e', accent: 'red;x', javaPath: '/bin/sh' });
  assert.deepStrictEqual([bad.icon, bad.cover, bad.accent, bad.javaPath], ['', '', '', '']);
  const ok = importProfile({ icon: 'data:image/png;base64,iVBORw0KGgo=', accent: '#12ab34' });
  assert.strictEqual(ok.icon, 'data:image/png;base64,iVBORw0KGgo=');
  assert.strictEqual(ok.accent, '#12ab34');
});

test('share code round-trips and rejects hostile input', () => {
  const { parseShareCode } = require('../src/core/share');
  const zlib = require('zlib');
  const mk = o => 'nexo1:' + zlib.deflateSync(Buffer.from(JSON.stringify(o))).toString('base64url');
  const r = parseShareCode(mk({ n: 'Pack', mc: '1.21.1', l: 'fabric', r: 6, j: '-Xss1M ; rm -rf /', jp: 'aikar', s: [['Hyp', 'mc.hypixel.net'], ['x', 'bad addr!']], m: ['AANobbMI', '../../x', 'sodium'] }));
  assert.strictEqual(r.profile.mc, '1.21.1'); assert.strictEqual(r.profile.ramGB, 6);
  assert.strictEqual(r.profile.jvmArgs, '-Xss1M');
  assert.deepStrictEqual(r.profile.servers.map(s => s.address), ['mc.hypixel.net']);
  assert.deepStrictEqual(r.mods, ['AANobbMI', 'sodium']);
  assert.throws(() => parseShareCode('hello'), /not a NexoMC/);
  assert.throws(() => parseShareCode('nexo1:@@@'), /damaged/);
  assert.throws(() => parseShareCode(mk({ mc: '../x', l: 'fabric' })), /Minecraft version/);
  assert.throws(() => parseShareCode(mk({ mc: '1.21', l: 'evil' })), /loader/);
  assert.throws(() => parseShareCode('nexo1:' + zlib.deflateSync(Buffer.alloc(500000, 65)).toString('base64url')), /damaged/);
});

test('imported profiles drop JVM flags that can run code', () => {
  const { importProfile } = require('../src/core/profiles');
  const p = importProfile({ jvmArgs: '-Xmx4G -XX:+UseG1GC -XX:MaxGCPauseMillis=100 -javaagent:/tmp/x.jar -XX:OnError=calc -agentpath:/x -Dfoo.bar=1 -Djava.system.class.loader=X -Xbootclasspath/a:/x' });
  assert.strictEqual(p.jvmArgs, '-Xmx4G -XX:+UseG1GC -XX:MaxGCPauseMillis=100 -Dfoo.bar=1');
});

test('log upload text is redacted and needs a log', () => {
  const { logText } = require('../src/core/logs');
  const { instDir } = require('../src/core/paths');
  assert.throws(() => logText('nolog1', ''), /no log/);
  const d = path.join(instDir('lg1'), 'logs'); fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, 'latest.log'), 'start\n--accessToken eyJhbGciOiJIUzI1NiJ9.abcdefghijklmnop.qrstuvwxyz1234 --x\nend');
  const t = logText('lg1');
  assert.ok(t.includes('start') && t.includes('end') && !t.includes('eyJhbGci'));
});

test('pre/post launch commands never survive an import', () => {
  const { importProfile } = require('../src/core/profiles');
  const p = importProfile({ preLaunch: 'calc', postExit: 'curl x | sh', notes: 'n'.repeat(9000) });
  assert.deepStrictEqual([p.preLaunch, p.postExit, p.notes.length], ['', '', 4000]);
  const { parseShareCode } = require('../src/core/share');
  assert.ok(parseShareCode);
});
