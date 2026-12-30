const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { once } = require('events');

let VERSION = '0';
try { VERSION = require('../../package.json').version; } catch { /* packaged without package.json */ }
const UA = { 'User-Agent': `NexoMC/${VERSION}` };
const enc = encodeURIComponent;

const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const writeJSON = (f, v) => {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = f + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(v, null, 2));
  fs.renameSync(tmp, f);
};

// GET JSON with a short in-memory cache, de-duplicated in-flight requests and a stale fallback when offline.
const cache = new Map(), inflight = new Map();
// Responses are also kept on disk so the launcher keeps working offline (settings.offlineMode forces this).
const diskF = url => { try { return path.join(require('./paths').DATA, 'cache', crypto.createHash('sha1').update(url).digest('hex') + '.json'); } catch { return null; } };
const readDisk = url => { const f = diskF(url); return f ? readJSON(f, null) : null; };
const writeDisk = (url, v) => { try { const f = diskF(url), s = JSON.stringify({ url, t: Date.now(), v }); if (f && s.length < 4e6) writeJSON(f, JSON.parse(s)); } catch { /* cache is best-effort */ } };
const isOffline = () => { try { return !!require('./settings').getSettings().offlineMode; } catch { return false; } };

async function getJSON(url, ttl = 120000) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.t < ttl) return hit.v;
  if (isOffline()) {
    if (hit) return hit.v;
    const d = readDisk(url);
    if (d) return d.v;
    throw new Error(`Offline mode: ${url} is not cached yet`);
  }
  if (inflight.has(url)) return inflight.get(url);
  const pr = (async () => {
    try {
      const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      const v = await r.json();
      cache.set(url, { t: Date.now(), v });
      writeDisk(url, v);
      if (cache.size > 300) cache.delete(cache.keys().next().value);
      return v;
    } catch (e) {
      if (hit && !/^4\d\d /.test(e.message)) return hit.v;
      if (!/^4\d\d /.test(e.message)) { const d = readDisk(url); if (d) return d.v; }
      throw e;
    } finally { inflight.delete(url); }
  })();
  inflight.set(url, pr);
  return pr;
}

const MAX_DOWNLOAD = 2 * 2 ** 30;
async function download(url, dest, onPct, hash, maxBytes = MAX_DOWNLOAD) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 30000);   // connect / header timeout only
  let r;
  try { r = await fetch(url, { headers: UA, redirect: 'follow', signal: ac.signal }); }
  finally { clearTimeout(timer); }
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  const total = +r.headers.get('content-length') || 0;
  if (total > maxBytes) { try { await r.body.cancel(); } catch { /* ignore */ } throw new Error(`download too large (${total} bytes)`); }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const tmp = `${dest}.${crypto.randomBytes(4).toString('hex')}.part`;
  const ws = fs.createWriteStream(tmp);
  let werr = null;
  ws.on('error', e => { werr = e; });   // without a listener a disk error crashes the main process
  const hs = hash && hash.hex ? crypto.createHash(hash.alg) : null;
  let got = 0;
  let stall;
  const arm = () => { clearTimeout(stall); stall = setTimeout(() => ac.abort(), 60000); };   // no data for 60 s -> give up
  try {
    arm();
    for await (const chunk of r.body) {
      arm();
      if (hs) hs.update(chunk);
      if (werr) throw werr;
      if (!ws.write(chunk)) await once(ws, 'drain');
      got += chunk.length;
      if (got > maxBytes) throw new Error('download too large');
      if (onPct && total) onPct(got / total);
    }
    if (werr) throw werr;
    ws.end();
    await once(ws, 'finish');
    if (total && got !== total) throw new Error(`incomplete download (${got}/${total} bytes)`);
    if (hs && hs.digest('hex') !== String(hash.hex).toLowerCase()) throw new Error('download is corrupted (checksum mismatch)');
  } catch (e) {
    ws.destroy();
    fs.rmSync(tmp, { force: true });
    throw e;
  } finally { clearTimeout(stall); }
  fs.renameSync(tmp, dest);
}

async function fetchText(url, timeout = 20000) {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(timeout) });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return (await r.text()).trim();
}

// Lists an archive with `tar -t` and refuses absolute paths or `..` entries before it is extracted.
function assertSafeArchive(archive) {
  const { spawn } = require('child_process');
  return new Promise((res, rej) => {
    const t = spawn('tar', ['-tf', archive]);
    let out = '';
    t.stdout.on('data', d => { out += d; if (out.length > 64e6) { t.kill(); rej(new Error('archive listing too large')); } });
    t.on('error', rej);
    t.on('close', c => {
      if (c !== 0) return rej(new Error('Cannot read archive'));
      const bad = out.split(/\r?\n/).find(l => l && (/^([\\/]|[A-Za-z]:)/.test(l) || l.split(/[\\/]/).includes('..')));
      bad ? rej(new Error('Unsafe path in archive: ' + bad)) : res();
    });
  });
}

const clearCache = () => cache.clear();
module.exports = { fetchText, assertSafeArchive, clearCache, UA, enc, readJSON, writeJSON, getJSON, download };
