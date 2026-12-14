require('./helper');
const test = require('node:test'), assert = require('node:assert');
const nbt = require('../src/core/nbt');
const { T } = nbt;

test('nbt round-trips (gzip) and get() walks paths', () => {
  const root = new Map([['Data', { type: T.COMPOUND, value: new Map([
    ['LevelName', { type: T.STRING, value: 'Wörld' }],
    ['RandomSeed', { type: T.LONG, value: -123456789012n }],
    ['SpawnX', { type: T.INT, value: 42 }],
    ['Pos', { type: T.LIST, value: { type: T.DOUBLE, items: [1.5, 64, -3.25] } }],
  ]) }]]);
  const buf = nbt.write({ name: '', root }, { gzip: true });
  const back = nbt.parse(buf);
  assert.strictEqual(nbt.get(back.root, 'Data', 'LevelName'), 'Wörld');
  assert.strictEqual(nbt.get(back.root, 'Data', 'RandomSeed'), -123456789012n);
  assert.deepStrictEqual(nbt.get(back.root, 'Data', 'Pos').items, [1.5, 64, -3.25]);
  assert.strictEqual(nbt.get(back.root, 'Data', 'Nope', 'x'), undefined);
  assert.ok(nbt.write(back).equals(nbt.write({ name: '', root })));
});

test('nbt rejects non-compound input', () => {
  assert.throws(() => nbt.parse(Buffer.from([1, 0, 0, 0])));
});
