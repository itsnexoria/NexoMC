// Health check: finds the common reasons a profile fails to launch or runs slowly.
const fs = require('fs');
const os = require('os');
const path = require('path');
const AdmZip = require('adm-zip');
const { RUNTIME, instDir, DATA } = require('./paths');
const { getProfile } = require('./profiles');
const { javaMajorFor, findJava } = require('./java');
const { jarKind, modId, compatible } = require('./jar');
const { findConflicts } = require('./conflicts');

async function diagnose(pid) {
  const p = getProfile(pid);
  const out = [];
  const add = (level, title, detail = '') => out.push({ level, title, detail });

  const major = await javaMajorFor(p.mc);
  if (p.javaPath) fs.existsSync(p.javaPath) ? add('ok', 'Custom Java found', p.javaPath) : add('bad', 'Custom Java path does not exist', p.javaPath);
  else findJava(path.join(RUNTIME, `java-${major}`))
    ? add('ok', `Java ${major} is installed`)
    : add('warn', `Java ${major} not downloaded yet`, 'It is downloaded automatically on first launch.');

  const total = Math.floor(os.totalmem() / 2 ** 30);
  if (p.ramGB > total - 1) add('bad', 'RAM allocation too high', `${p.ramGB} GB of ${total} GB system memory - the game may not start.`);
  else if (p.ramGB < 2 && p.loader !== 'vanilla') add('warn', 'Low RAM for a modded game', `${p.ramGB} GB allocated, 3-4 GB is a safer minimum.`);
  else add('ok', `${p.ramGB} GB RAM allocated`, `${total} GB in this system`);

  if (p.loader !== 'vanilla') {
    const dir = path.join(instDir(p.id), 'mods');
    const jars = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.jar')) : [];
    const wrong = [], ids = new Map();
    for (const j of jars) {
      const file = path.join(dir, j);
      if (!compatible(jarKind(file), p.loader)) wrong.push(j);
      const id = modId(file);
      if (id) ids.set(id, [...(ids.get(id) || []), j]);
    }
    add('ok', `${jars.length} mods enabled`);
    if (wrong.length) add('bad', `${wrong.length} mods built for a different loader than ${p.loader}`, 'These crash the game: ' + wrong.slice(0, 6).join(', '));
    const dups = [...ids].filter(([, v]) => v.length > 1);
    if (dups.length) add('bad', 'Duplicate mods', dups.slice(0, 5).map(([k, v]) => `${k}: ${v.join(' + ')}`).join('; '));
    if (p.loader === 'fabric' && !jars.some(j => /sodium/i.test(j))) add('warn', 'Sodium is not installed', 'Turn on "Auto-install FPS mods" in Settings for much higher FPS.');
    if (p.loader === 'fabric' && !jars.some(j => /fabric-api/i.test(j)) && jars.length) add('warn', 'Fabric API is missing', 'Most Fabric mods require it.');
  }

  try {
    const s = fs.statfsSync(DATA);
    const free = (s.bavail * s.bsize) / 2 ** 30;
    free < 5 ? add('warn', 'Low disk space', `${free.toFixed(1)} GB free`) : add('ok', 'Disk space', `${free.toFixed(0)} GB free`);
  } catch { /* statfs unavailable */ }

  try {
    const r = await fetch('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json', { method: 'HEAD', signal: AbortSignal.timeout(4000) });
    r.ok ? add('ok', 'Mojang servers reachable') : add('warn', 'Mojang servers returned ' + r.status);
  } catch { add('warn', 'Cannot reach Mojang servers', 'Check your internet connection.'); }

  return out;
}


const RULES = [
  [/OutOfMemoryError|Java heap space/i, 'Out of memory', 'Raise the RAM slider in Settings (try 2 GB more) and close other programs.', 'ram'],
  [/UnsupportedClassVersionError|class file version/i, 'Wrong Java version', 'Clear the custom Java path in Settings so NexoMC picks the right Java automatically.', 'java'],
  [/Incompatible mod set|Mod resolution failed|Unmet dependency|mandatory dependencies|requires version|Missing or unsupported/i, 'Mod dependency problem', 'A mod needs another mod or a different version. Run the Health check, use Update all in Content, or remove the mod named in the report.', 'deps'],
  [/Mixin apply failed|MixinTransformerError|InvalidInjectionException|MixinApplyError/i, 'Mod conflict (Mixin)', 'Two mods clash. Disable the most recently added mods one by one to find the culprit.', 'suspects'],
  [/NoClassDefFoundError|ClassNotFoundException/i, 'Missing class or library', 'Usually a missing library mod (such as Fabric API) or a mod for the wrong loader or version.', 'deps'],
  [/GLFW error \d+|Pixel format not accelerated|GL_INVALID_|OpenGL error|Failed to initialize OpenGL/i, 'Graphics driver problem', 'Update your GPU drivers, then try the Max FPS preset or disable shaders.', 'gpu'],
  [/Found duplicate mods|Duplicate mods? (?:found|detected)|DuplicateModsFoundException/i, 'Duplicate mods', 'The same mod is installed twice. Use Clean duplicates in Content.', 'dups'],
  [/EXCEPTION_ACCESS_VIOLATION|SIGSEGV|A fatal error has been detected by the Java Runtime Environment/i, 'Native crash (driver/overlay)', 'Update GPU drivers and close overlays (Discord, Steam, RTSS, OBS hooks), then try again.', 'gpu'],
  [/Could not reserve enough space|Invalid maximum heap size/i, 'Cannot allocate that much RAM', 'Lower the RAM slider in Settings.', 'lowram'],
]

const ACTION_LABELS = {
  dups: 'Remove duplicate mods', ram: 'Add 2 GB RAM', lowram: 'Lower RAM', java: 'Use automatic Java', gpu: 'Apply Max FPS preset',
  deps: 'Install Fabric API / disable wrong-loader mods', suspects: 'Disable suspect mods', conflicts: 'Disable conflicting mods'
};
const IGNORE = new Set(['minecraft', 'java', 'fabricloader', 'fabric-loader', 'fabric', 'mixin', 'mixins', 'forge', 'neoforge', 'quilt_loader', 'fabric-api']);

// One log line -> a hint while the game is still running (or null). Cheap enough to call on every line.
function liveHint(line) {
  const s = String(line);
  if (s.length > 2000 || !/Exception|Error|error|crash|duplicate|fatal|failed|Failed/i.test(s)) return null;
  const r = RULES.find(([re]) => re.test(s));
  return r ? { title: r[1], fix: r[2], action: r[3] || null, label: ACTION_LABELS[r[3]] || '' } : null;
}

function suspectJars(pid, text) {
  const ids = new Set();
  const sus = text.match(/Suspected Mods?:\s*([\s\S]*?)(?:\n\s*\n|$)/);
  if (sus) for (const m of sus[1].matchAll(/\(([\w.-]+)\)/g)) ids.add(m[1].toLowerCase());
  for (const m of text.matchAll(/([\w.-]+)\.mixins?\.json/g)) ids.add(m[1].toLowerCase().replace(/\.mixins?$/, ''));
  for (const m of text.matchAll(/(?:Mod ID|mod id|modid)[:= ]+'?([\w.-]+)'?/g)) ids.add(m[1].toLowerCase());
  const dir = path.join(instDir(pid), 'mods');
  let jars = [];
  try { jars = fs.readdirSync(dir).filter(f => f.endsWith('.jar')); } catch { return []; }
  return jars.filter(j => { const id = (modId(path.join(dir, j)) || '').toLowerCase(); return (id && !IGNORE.has(id) && ids.has(id)) || [...ids].some(i => i.length > 3 && !IGNORE.has(i) && j.toLowerCase().includes(i)); });
}

function analyzeCrash(pid) {
  const dir = instDir(pid);
  const crashDir = path.join(dir, 'crash-reports');
  const reports = fs.existsSync(crashDir) ? fs.readdirSync(crashDir).map(f => path.join(crashDir, f)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs) : [];
  const latest = path.join(dir, 'logs', 'latest.log');
  const mt = f => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };
  let file = reports[0] && mt(reports[0]) >= mt(latest) ? reports[0] : (mt(latest) ? latest : reports[0] || latest);
  let text = '';
  try { text = fs.readFileSync(file, 'utf8').slice(-200000); } catch { file = ''; }
  const findings = RULES.filter(([re]) => re.test(text)).map(([, title, fix, act]) => ({ title, fix, action: act || null, label: ACTION_LABELS[act] || '' }));
  const suspects = suspectJars(pid, text);
  for (const f of findings) if (f.action === 'suspects') { if (suspects.length) f.fix += ' Suspects: ' + suspects.slice(0, 4).join(', '); else f.action = null; }
  const conflicts = findConflicts(pid);
  if (conflicts.length) findings.push({ title: 'Conflicting mods', fix: conflicts.map(c => `${c.file} (${c.reason})`).join('; '), action: 'conflicts', label: ACTION_LABELS.conflicts });
  const excerpt = (text.match(/^.*(Exception|Error|Caused by).*$/m) || [''])[0].slice(0, 240);
  return { file, name: file ? path.basename(file) : '', findings, suspects, excerpt, text: text.slice(-30000), time: file && fs.existsSync(file) ? fs.statSync(file).mtimeMs : 0 };
}

module.exports = { diagnose, analyzeCrash, suspectJars, liveHint };
