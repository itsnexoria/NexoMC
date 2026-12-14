// Minimal NBT reader/writer (big-endian, as used by level.dat and servers.dat). Tags keep their type so files round-trip.
const zlib = require('zlib');

const T = { END: 0, BYTE: 1, SHORT: 2, INT: 3, LONG: 4, FLOAT: 5, DOUBLE: 6, BYTE_ARRAY: 7, STRING: 8, LIST: 9, COMPOUND: 10, INT_ARRAY: 11, LONG_ARRAY: 12 };

function readTag(b, o, type) {
  switch (type) {
    case T.BYTE: return [b.readInt8(o), o + 1];
    case T.SHORT: return [b.readInt16BE(o), o + 2];
    case T.INT: return [b.readInt32BE(o), o + 4];
    case T.LONG: return [b.readBigInt64BE(o), o + 8];
    case T.FLOAT: return [b.readFloatBE(o), o + 4];
    case T.DOUBLE: return [b.readDoubleBE(o), o + 8];
    case T.BYTE_ARRAY: { const n = b.readInt32BE(o); return [b.subarray(o + 4, o + 4 + n), o + 4 + n]; }
    case T.STRING: { const n = b.readUInt16BE(o); return [b.toString('utf8', o + 2, o + 2 + n), o + 2 + n]; }
    case T.LIST: {
      const t = b.readInt8(o), n = b.readInt32BE(o + 1); let p = o + 5; const items = [];
      for (let i = 0; i < n; i++) { const [v, np] = readTag(b, p, t); items.push(v); p = np; }
      return [{ type: t, items }, p];
    }
    case T.COMPOUND: {
      const m = new Map(); let p = o;
      for (;;) {
        const t = b.readInt8(p++); if (t === T.END) break;
        const n = b.readUInt16BE(p); const name = b.toString('utf8', p + 2, p + 2 + n); p += 2 + n;
        const [v, np] = readTag(b, p, t); m.set(name, { type: t, value: v }); p = np;
      }
      return [m, p];
    }
    case T.INT_ARRAY: { const n = b.readInt32BE(o); const a = []; for (let i = 0; i < n; i++) a.push(b.readInt32BE(o + 4 + i * 4)); return [a, o + 4 + n * 4]; }
    case T.LONG_ARRAY: { const n = b.readInt32BE(o); const a = []; for (let i = 0; i < n; i++) a.push(b.readBigInt64BE(o + 4 + i * 8)); return [a, o + 4 + n * 8]; }
    default: throw new Error('Unknown NBT tag ' + type);
  }
}

// Returns { name, root: Map } from raw (optionally gzipped) bytes.
function parse(buf) {
  if (buf[0] === 0x1f && buf[1] === 0x8b) buf = zlib.gunzipSync(buf);
  if (buf.readInt8(0) !== T.COMPOUND) throw new Error('Not an NBT compound file');
  const n = buf.readUInt16BE(1);
  const [root] = readTag(buf, 3 + n, T.COMPOUND);
  return { name: buf.toString('utf8', 3, 3 + n), root };
}

const str = s => { const d = Buffer.from(s, 'utf8'); const h = Buffer.alloc(2); h.writeUInt16BE(d.length); return Buffer.concat([h, d]); };
function writeTag(type, v) {
  const mk = (n, f) => { const b = Buffer.alloc(n); f(b); return b; };
  switch (type) {
    case T.BYTE: return mk(1, b => b.writeInt8(v));
    case T.SHORT: return mk(2, b => b.writeInt16BE(v));
    case T.INT: return mk(4, b => b.writeInt32BE(v));
    case T.LONG: return mk(8, b => b.writeBigInt64BE(BigInt(v)));
    case T.FLOAT: return mk(4, b => b.writeFloatBE(v));
    case T.DOUBLE: return mk(8, b => b.writeDoubleBE(v));
    case T.BYTE_ARRAY: return Buffer.concat([mk(4, b => b.writeInt32BE(v.length)), v]);
    case T.STRING: return str(v);
    case T.LIST: return Buffer.concat([mk(5, b => { b.writeInt8(v.items.length ? v.type : v.type || 0); b.writeInt32BE(v.items.length, 1); }), ...v.items.map(x => writeTag(v.type, x))]);
    case T.COMPOUND: { const parts = []; for (const [k, t] of v) parts.push(Buffer.from([t.type]), str(k), writeTag(t.type, t.value)); parts.push(Buffer.from([0])); return Buffer.concat(parts); }
    case T.INT_ARRAY: return Buffer.concat([mk(4, b => b.writeInt32BE(v.length)), ...v.map(x => mk(4, b => b.writeInt32BE(x)))]);
    case T.LONG_ARRAY: return Buffer.concat([mk(4, b => b.writeInt32BE(v.length)), ...v.map(x => mk(8, b => b.writeBigInt64BE(BigInt(x))))]);
    default: throw new Error('Unknown NBT tag ' + type);
  }
}
function write({ name = '', root }, { gzip = false } = {}) {
  const out = Buffer.concat([Buffer.from([T.COMPOUND]), str(name), writeTag(T.COMPOUND, root)]);
  return gzip ? zlib.gzipSync(out) : out;
}

// Convenience: get nested value by path, e.g. get(root, 'Data', 'Player', 'Pos') -> raw value or undefined.
function get(root, ...keys) {
  let cur = root;
  for (const k of keys) { if (!(cur instanceof Map)) return undefined; const t = cur.get(k); if (!t) return undefined; cur = t.value; }
  return cur;
}

module.exports = { T, parse, write, get };
