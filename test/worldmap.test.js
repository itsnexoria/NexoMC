require('./helper');
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path'), zlib = require('zlib');
const nbt = require('../src/core/nbt'); const { T } = nbt;
const { colorOf } = require('../src/core/worldmap');

const S = (v) => ({ type: T.STRING, value: v });
function chunkNbt() {
  // 1.18+ layout: one section (Y=3, y 48..63) of grass; heightmap says surface top is y=63 -> value = 63 - (-64) + 1 = 128
  const per = 7, longs = []; for (let i = 0; i < 37; i++) { let v = 0n; for (let k = 0; k < per && i * per + k < 256; k++) v |= 128n << BigInt(k * 9); longs.push(v); }
  const sec = new Map([['Y', { type: T.BYTE, value: 3 }], ['block_states', { type: T.COMPOUND, value: new Map([['palette', { type: T.LIST, value: { type: T.COMPOUND, items: [new Map([['Name', S('minecraft:grass_block')]])] } }]]) }]]);
  const hm = new Map([['WORLD_SURFACE', { type: T.LONG_ARRAY, value: longs }]]);
  const root = new Map([['DataVersion', { type: T.INT, value: 3700 }], ['sections', { type: T.LIST, value: { type: T.COMPOUND, items: [sec] } }], ['Heightmaps', { type: T.COMPOUND, value: hm }]]);
  return zlib.deflateSync(nbt.write({ name: '', root }));
}

test('renders a synthetic 1.18 region as grass-coloured terrain', async () => {
  const paths = require('../src/core/paths');
  const world = path.join(paths.instDir('p1'), 'saves', 'W');
  fs.mkdirSync(path.join(world, 'region'), { recursive: true });
  fs.writeFileSync(path.join(world, 'level.dat'), nbt.write({ name: '', root: new Map([['Data', { type: T.COMPOUND, value: new Map() }]]) }, { gzip: true }));
  const c = chunkNbt(), hdr = Buffer.alloc(8192);
  hdr.writeUInt32BE((2 << 8) | 1, 0); // chunk (0,0) at sector 2, 1 sector long
  const rec = Buffer.alloc(4096); rec.writeUInt32BE(c.length + 1, 0); rec[4] = 2; c.copy(rec, 5);
  fs.writeFileSync(path.join(world, 'region', 'r.0.0.mca'), Buffer.concat([hdr, rec]));
  const { renderMap } = require('../src/core/worldmap');
  const r = await renderMap('p1', 'W', { cx: 8, cz: 8, radius: 4 });
  assert.strictEqual(r.chunks, 1);
  assert.match(r.png, /^data:image\/png;base64,/);
  const png = Buffer.from(r.png.split(',')[1], 'base64');
  assert.deepStrictEqual([...png.subarray(1, 4)], [80, 78, 71]);
  const raw = zlib.inflateSync(Buffer.concat((() => { const out = []; let o = 8; while (o < png.length) { const l = png.readUInt32BE(o), t = png.toString('latin1', o + 4, o + 8); if (t === 'IDAT') out.push(png.subarray(o + 8, o + 8 + l)); o += 12 + l; } return out; })()));
  const px = (x, y) => raw.subarray(y * (r.size * 3 + 1) + 1 + x * 3, y * (r.size * 3 + 1) + 1 + x * 3 + 3);
  const [R, G, B] = px(r.size / 2 + 1, r.size / 2 + 1); // chunk 0,0 starts at origin+radius chunks
  assert.ok(G > R && G > B, `expected green, got ${[R, G, B]}`);
  assert.deepStrictEqual([...px(0, 0)], [24, 24, 24]); // unloaded = background
});

test('colorOf maps common blocks', () => {
  assert.deepStrictEqual(colorOf('minecraft:water'), [48, 86, 220]);
  assert.strictEqual(colorOf('minecraft:weird_block').length, 3);
});
