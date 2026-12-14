// Picks JVM flags (and a RAM suggestion) from the machine's CPU / RAM and the profile's content.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { instDir } = require('./paths');

const count = (pid, sub, ext) => {
  try { return fs.readdirSync(path.join(instDir(pid), sub)).filter(f => f.endsWith(ext)).length; } catch { return 0; }
};

function tune(p, major = 21) {
  const cores = os.cpus().length;
  const total = os.totalmem() / 2 ** 30;
  const free = os.freemem() / 2 ** 30;
  const mods = count(p.id, 'mods', '.jar');
  const shaders = count(p.id, 'shaderpacks', '.zip') > 0;
  const notes = [];

  let rec = p.loader === 'vanilla' ? 3 : 4;
  if (mods > 60) rec = 5;
  if (mods > 120) rec = 6;
  if (mods > 220) rec = 8;
  if (shaders) rec += 1;
  rec = Math.max(2, Math.min(rec, Math.floor(total - 3), 16));
  notes.push(`${mods} mods${shaders ? ' + shaders' : ''} -> ${rec} GB recommended`);

  const ram = Math.max(1, Math.min(64, Math.round(+p.autoRam ? rec : +p.ramGB || rec)));
  const base = ['-XX:+UnlockExperimentalVMOptions', '-XX:+DisableExplicitGC', '-XX:+PerfDisableSharedMem', '-XX:ReservedCodeCacheSize=256M'];
  let gc, flags;
  if (major >= 21 && major < 24 && ram >= 6 && cores >= 6) {
    gc = 'zgc';
    flags = ['-XX:+UseZGC', '-XX:+ZGenerational'];
    notes.push(`${cores} threads and ${ram} GB heap -> Generational ZGC (lowest stutter)`);
  } else if (major >= 24 && ram >= 6 && cores >= 6) {
    gc = 'zgc'; flags = ['-XX:+UseZGC'];
    notes.push(`${cores} threads and ${ram} GB heap -> ZGC (generational by default)`);
  } else {
    gc = 'g1';
    const big = ram > 12;
    flags = ['-XX:+UseG1GC', '-XX:MaxGCPauseMillis=130', '-XX:+ParallelRefProcEnabled', `-XX:G1NewSizePercent=${big ? 40 : 30}`,
      `-XX:G1MaxNewSizePercent=${big ? 50 : 40}`, `-XX:G1HeapRegionSize=${ram >= 8 ? '16M' : '8M'}`, `-XX:G1ReservePercent=${big ? 15 : 20}`,
      '-XX:G1MixedGCCountTarget=4', `-XX:InitiatingHeapOccupancyPercent=${big ? 20 : 15}`, '-XX:SurvivorRatio=32', '-XX:MaxTenuringThreshold=1',
      `-XX:ParallelGCThreads=${Math.max(2, Math.min(cores, 8))}`, '-XX:+UseStringDeduplication'];
    notes.push(cores < 6 ? `${cores} threads -> tuned G1GC (ZGC needs 6+)` : `${ram} GB heap -> tuned G1GC`);
  }
  if (ram >= 8 && free > ram + 2) { flags.push('-XX:+AlwaysPreTouch'); notes.push('plenty of free memory -> pre-touch heap (smoother)'); }
  return { ramGB: ram, recommendedGB: rec, gc, flags: [...base, ...flags], notes, cores, totalGB: Math.floor(total) };
}

module.exports = { tune };
