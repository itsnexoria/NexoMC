// One-click support bundle: logs, crash reports, mod list, profile and system info (secrets redacted).
const fs = require('fs');
const os = require('os');
const path = require('path');
const AdmZip = require('adm-zip');
const { app } = require('electron');
const { instDir } = require('./paths');
const { getProfile } = require('./profiles');

const HOME = os.homedir();
const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// the home folder in any slash style, so a pasted log does not reveal the Windows/Linux username
const homeRe = HOME && HOME.length > 3 ? new RegExp(HOME.split(/[\\/]+/).filter(Boolean).map(esc).join('[\\\\/]+'), 'gi') : null;
const redact = s => String(s)
  .replace(homeRe || /$^/, '~')
  .replace(/(--(?:accessToken|clientId|xuid|session)\s+)\S+/gi, '$1[redacted]')
  .replace(/(access_?token["'=:\s]+)[\w.-]{20,}/gi, '$1[redacted]')
  .replace(/eyJ[\w-]{20,}\.[\w-]{10,}\.[\w-]{10,}/g, '[redacted-jwt]');

const newest = (dir, test, n) => {
  try {
    return fs.readdirSync(dir).filter(test).map(f => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs }))
      .sort((a, b) => b.t - a.t).slice(0, n).map(x => x.f);
  } catch { return []; }
};

function exportLogs(pid, out, consoleText = '') {
  const p = getProfile(pid);
  const dir = instDir(pid);
  const z = new AdmZip();
  const add = (name, text) => z.addFile(name, Buffer.from(redact(text)));
  const { javaPath, cover, icon, ...prof } = p;   // cover / icon are big data URLs, not useful for support
  add('profile.json', JSON.stringify(prof, null, 2));
  add('system.txt', [
    `NexoMC ${app.getVersion()} (Electron ${process.versions.electron})`,
    `${os.type()} ${os.release()} ${os.arch()}`,
    `CPU: ${os.cpus()[0]?.model} x${os.cpus().length}`,
    `RAM: ${(os.totalmem() / 2 ** 30).toFixed(1)} GB total, ${(os.freemem() / 2 ** 30).toFixed(1)} GB free`
  ].join('\n'));
  let n = 0;
  for (const f of ['latest.log', 'debug.log']) {
    const lf = path.join(dir, 'logs', f);
    if (fs.existsSync(lf)) { add('game/' + f, fs.readFileSync(lf, 'utf8').slice(-2_000_000)); n++; }
  }
  for (const f of newest(path.join(dir, 'crash-reports'), x => x.endsWith('.txt'), 3)) { add('crash-reports/' + f, fs.readFileSync(path.join(dir, 'crash-reports', f), 'utf8')); n++; }
  for (const f of newest(dir, x => /^hs_err_pid.*\.log$/.test(x), 1)) { add(f, fs.readFileSync(path.join(dir, f), 'utf8')); n++; }
  const mods = newest(path.join(dir, 'mods'), () => true, 2000).sort();
  add('mods.txt', mods.join('\n') || '(no mods)');
  if (consoleText) { add('launcher-console.txt', consoleText.slice(-1_000_000)); n++; }
  z.writeZip(out);
  return { files: n, size: fs.statSync(out).size };
}

// Text for a paste upload: the newest game log (or the launcher console), secrets redacted, capped to what mclo.gs accepts.
function logText(pid, consoleText = '') {
  const f = path.join(instDir(pid), 'logs', 'latest.log');
  let t = '';
  try { t = fs.readFileSync(f, 'utf8'); } catch { /* no game log yet */ }
  if (!t.trim()) t = String(consoleText || '');
  if (!t.trim()) throw new Error('There is no log to upload yet - launch the game first');
  const lines = redact(t).split(/\r?\n/);
  return lines.slice(-20000).join('\n').slice(-9_000_000);
}

// Uploads to mclo.gs (a public Minecraft log paste site) and returns its link. The caller asks the user first.
async function uploadLog(pid, consoleText) {
  const body = new URLSearchParams({ content: logText(pid, consoleText) });
  const r = await fetch('https://api.mclo.gs/1/log', { method: 'POST', body, signal: AbortSignal.timeout(30000) });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.success) throw new Error(j?.error || `mclo.gs returned ${r.status}`);
  return { url: j.url };
}

module.exports = { exportLogs, redact, logText, uploadLog };
