require('./helper');
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'src', 'core');
test('every core module loads', () => {
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) assert.doesNotThrow(() => require(path.join(dir, f)), f);
});
test('no duplicate export names across core modules (later spread would shadow earlier)', () => {
  const seen = new Map(), dup = [];
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.js') && f !== 'index.js')) {
    for (const k of Object.keys(require(path.join(dir, f)))) { if (seen.has(k) && !['T'].includes(k)) dup.push(`${k}: ${seen.get(k)} & ${f}`); else seen.set(k, f); }
  }
  assert.deepStrictEqual(dup, []);
});

test('modmeta pin/note + pinned update guard', async () => {
  const fs = require('fs'), path = require('path'), os = require('os');
  const { instDir } = require('../src/core/paths');
  const pid = 'mm-' + Date.now(); fs.mkdirSync(instDir(pid), { recursive: true });
  const mm = require('../src/core/modmeta');
  mm.setModMeta(pid, 'a.jar.disabled', { pin: true, note: 'x'.repeat(900) });
  assert.equal(mm.isPinned(pid, 'a.jar'), true);
  assert.equal(mm.getModMeta(pid)['a.jar'].note.length, 500);
  assert.throws(() => mm.setModMeta(pid, '..', { pin: true }));
  await assert.rejects(require('../src/core/updates').updateMod(pid, 'a.jar'), /pinned/);
  mm.setModMeta(pid, 'a.jar', { pin: false, note: '' });
  assert.deepEqual(mm.getModMeta(pid), {});
});

test('crash analyzer recognises new rules', () => {
  const fs = require('fs'), path = require('path');
  const { instDir } = require('../src/core/paths');
  const pid = 'cr-' + Date.now(), d = path.join(instDir(pid), 'crash-reports'); fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, 'crash-1.txt'), 'Found duplicate mods: sodium\n# A fatal error has been detected by the Java Runtime Environment:\n EXCEPTION_ACCESS_VIOLATION');
  const titles = require('../src/core/doctor').analyzeCrash(pid).findings.map(f => f.title);
  assert.ok(titles.includes('Duplicate mods') && titles.includes('Native crash (driver/overlay)'));
});

test('resource pack manager orders packs and keeps built-ins', () => {
  const fs = require('fs'), path = require('path'); const AdmZip = require('adm-zip');
  const { instDir } = require('../src/core/paths');
  const pid = 'rp-' + Date.now(), d = path.join(instDir(pid), 'resourcepacks'); fs.mkdirSync(d, { recursive: true });
  for (const n of ['A.zip', 'B.zip']) { const z = new AdmZip(); z.addFile('pack.mcmeta', Buffer.from(JSON.stringify({ pack: { pack_format: 34, description: { text: n + ' pack' } } }))); z.writeZip(path.join(d, n)); }
  fs.writeFileSync(path.join(instDir(pid), 'options.txt'), 'fov:70\nresourcePacks:["vanilla","file/A.zip"]\n');
  const rp = require('../src/core/rpacks');
  let r = rp.listRpacks(pid);
  assert.deepEqual(r.active.map(x => x.file), ['A.zip']); assert.equal(r.available[0].description, 'B.zip pack');
  r = rp.setRpacks(pid, ['B.zip', 'A.zip', '../evil.zip', 'nope.zip']);
  assert.deepEqual(r.active.map(x => x.file), ['B.zip', 'A.zip']);
  const txt = fs.readFileSync(path.join(instDir(pid), 'options.txt'), 'utf8');
  assert.match(txt, /resourcePacks:\["vanilla","file\/A.zip","file\/B.zip"\]/); assert.match(txt, /fov:70/);
});
