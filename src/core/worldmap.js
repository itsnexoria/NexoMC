// Top-down terrain map from Anvil region files (1.16+). One pixel = 4x4 blocks, sampled from heightmaps + block palettes.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const nbt = require('./nbt');
const { worldDir } = require('./worlds');

const COLORS = [
  [/water|kelp|seagrass/, [48, 86, 220]], [/lava/, [220, 100, 20]], [/ice|snow_block|powder_snow/, [200, 225, 250]], [/^snow$|snow$/, [250, 250, 250]],
  [/grass_block|^grass|fern|moss/, [95, 159, 53]], [/mycelium/, [111, 99, 105]], [/podzol/, [90, 63, 28]], [/leaves|azalea|vine/, [50, 110, 40]],
  [/sand$|^sand|sandstone/, [219, 207, 163]], [/red_sand/, [190, 100, 40]], [/gravel/, [131, 127, 126]], [/clay/, [158, 164, 176]],
  [/deepslate|tuff|basalt|blackstone/, [70, 70, 75]], [/terracotta/, [152, 94, 67]], [/netherrack|crimson|nether_wart|magma/, [110, 40, 40]], [/warped/, [30, 130, 130]],
  [/end_stone/, [220, 220, 160]], [/obsidian/, [20, 15, 30]], [/_log|_wood|planks|stem/, [130, 100, 60]], [/dirt|mud|rooted|farmland|path/, [134, 96, 67]],
  [/stone|cobble|andesite|diorite|granite|ore|bedrock|calcite|dripstone/, [125, 125, 125]], [/cactus|bamboo|melon|pumpkin|hay/, [90, 140, 50]], [/flower|tulip|poppy|dandelion|rose|lilac|peony/, [95, 159, 53]],
];
const colorOf = name => {
  const n = String(name).replace('minecraft:', '');
  for (const [re, c] of COLORS) if (re.test(n)) return c;
  let h = 0; for (const ch of n) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return [90 + (h & 63), 90 + ((h >> 6) & 63), 90 + ((h >> 12) & 63)];
};
const isWater = n => /water$|^minecraft:(kelp|seagrass|tall_seagrass|bubble_column)/.test(n);
const isAir = n => /(^|:)(air|cave_air|void_air)$/.test(n);

function readChunk(buf, lx, lz) {
  const e = buf.readUInt32BE(4 * (lx + lz * 32));
  const off = (e >>> 8) * 4096, n = e & 255;
  if (!e || !n || off + 5 > buf.length) return null;
  const len = buf.readUInt32BE(off), comp = buf[off + 4];
  const data = buf.subarray(off + 5, off + 4 + len);
  try {
    const raw = comp === 2 ? zlib.inflateSync(data) : comp === 1 ? zlib.gunzipSync(data) : comp === 3 ? data : null;
    return raw ? nbt.parse(raw).root : null;
  } catch { return null; }
}

// Read `count` fixed-width entries packed without spanning longs (1.16+).
function unpack(longs, bits, idx) {
  const per = Math.floor(64 / bits), li = Math.floor(idx / per), sh = BigInt((idx % per) * bits);
  const l = longs[li]; if (l === undefined) return 0;
  return Number((BigInt.asUintN(64, l) >> sh) & ((1n << BigInt(bits)) - 1n));
}
const lval = (root, ...k) => nbt.get(root, ...k);

function chunkColumns(root, offX, offZ, step) {
  const dv = Number(lval(root, 'DataVersion') ?? 0);
  if (dv < 2566) return null; // pre-1.16 packs entries across longs
  const L = root.get('Level') ? root.get('Level').value : root;
  const secs = (L.get('sections') || L.get('Sections'))?.value?.items;
  const hm = L.get('Heightmaps')?.value;
  const ws = hm?.get('WORLD_SURFACE')?.value, of = hm?.get('OCEAN_FLOOR')?.value;
  if (!secs || !ws) return null;
  const minY = dv >= 2825 ? -64 : 0;
  const bySec = new Map();
  for (const s of secs) {
    const y = s.get('Y').value;
    const bs = s.get('block_states')?.value;
    const pal = (bs ? bs.get('palette') : s.get('Palette'))?.value?.items;
    const data = (bs ? bs.get('data') : s.get('BlockStates'))?.value;
    if (pal) bySec.set(y, { pal: pal.map(p => p.get('Name').value), data });
  }
  const blockAt = (x, y, z) => {
    const s = bySec.get(y >> 4); if (!s) return null;
    if (s.pal.length === 1 || !s.data) return s.pal[0];
    const bits = Math.max(4, Math.ceil(Math.log2(s.pal.length)));
    return s.pal[unpack(s.data, bits, ((y & 15) << 8) | (z << 4) | x)];
  };
  const out = [];
  for (let sz = 0; sz < 16 / step; sz++) for (let sx = 0; sx < 16 / step; sx++) {
    const x = sx * step + (step >> 1), z = sz * step + (step >> 1);
    let y = minY + unpack(ws, 9, x + z * 16) - 1, name = blockAt(x, y, z), tries = 0;
    while (name && isAir(name) && tries++ < 8) name = blockAt(x, --y, z);
    if (!name) { out.push(null); continue; }
    let depth = 0;
    if (isWater(name) && of) depth = Math.max(0, y - (minY + unpack(of, 9, x + z * 16) - 1));
    out.push({ sx, sz, y, name, depth });
  }
  return out;
}

const crcT = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = b => { let c = ~0; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
function png(w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3);
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]); const o = Buffer.alloc(4); o.writeUInt32BE(crc(b)); const l = Buffer.alloc(4); l.writeUInt32BE(d.length); return Buffer.concat([l, b, o]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const DIMS = { overworld: 'region', end: path.join('DIM1', 'region') };
const tick = () => new Promise(r => setImmediate(r));

// Render the area around (cx, cz) in blocks. radius in chunks (max 64). Returns a PNG data URL + the block coords of its top-left pixel.
async function renderMap(pid, name, { cx = 0, cz = 0, radius = 32, dim = 'overworld' } = {}) {
  const d = worldDir(pid, name);
  const rdir = path.join(d, DIMS[dim] || DIMS.overworld);
  if (!fs.existsSync(rdir)) throw new Error('No terrain saved for this dimension yet');
  radius = Math.max(4, Math.min(64, radius | 0));
  const STEP = 4, c0x = (cx >> 4) - radius, c0z = (cz >> 4) - radius, n = radius * 2;
  const W = n * (16 / STEP), cell = new Array(W * W).fill(null);
  let chunks = 0, unsupported = 0;
  for (let rz = c0z >> 5; rz <= (c0z + n - 1) >> 5; rz++) for (let rx = c0x >> 5; rx <= (c0x + n - 1) >> 5; rx++) {
    const f = path.join(rdir, `r.${rx}.${rz}.mca`);
    if (!fs.existsSync(f)) continue;
    const buf = fs.readFileSync(f);
    if (buf.length < 8192) continue;
    for (let lz = 0; lz < 32; lz++) for (let lx = 0; lx < 32; lx++) {
      const gx = rx * 32 + lx - c0x, gz = rz * 32 + lz - c0z;
      if (gx < 0 || gz < 0 || gx >= n || gz >= n) continue;
      const root = readChunk(buf, lx, lz); if (!root) continue;
      const cols = chunkColumns(root, 0, 0, STEP);
      if (!cols) { unsupported++; continue; }
      chunks++;
      const per = 16 / STEP;
      for (const c of cols) if (c) cell[(gz * per + c.sz) * W + gx * per + c.sx] = c;
    }
    await tick();
  }
  const rgb = Buffer.alloc(W * W * 3, 24);
  for (let i = 0; i < cell.length; i++) {
    const c = cell[i]; if (!c) continue;
    let col = colorOf(c.name);
    if (c.depth) { const k = Math.max(0.35, 1 - c.depth * 0.06); col = col.map(v => v * k); }
    else { // relief shading against the north-west neighbour
      const nb = cell[i - W - 1]; const dy = nb && i % W && i >= W ? c.y - nb.y : 0;
      const k = 1 + Math.max(-0.25, Math.min(0.25, dy * 0.05)); col = col.map(v => v * k);
    }
    rgb[i * 3] = Math.min(255, col[0]); rgb[i * 3 + 1] = Math.min(255, col[1]); rgb[i * 3 + 2] = Math.min(255, col[2]);
  }
  const buf = png(W, W, rgb);
  return { png: 'data:image/png;base64,' + buf.toString('base64'), size: W, blocksPerPx: STEP, originX: c0x * 16, originZ: c0z * 16, chunks, unsupported };
}

module.exports = { renderMap, colorOf };
