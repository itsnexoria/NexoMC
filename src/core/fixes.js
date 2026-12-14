// One-click fixes offered by the crash viewer.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { instDir } = require('./paths');
const { loadProfiles, saveProfiles, getProfile } = require('./profiles');
const { jarKind, modId, compatible } = require('./jar');
const { installContent } = require('./content');
const { applyPreset } = require('./presets');
const { resolveConflicts } = require('./conflicts');
const { analyzeCrash, suspectJars } = require('./doctor');

const patch = (pid, fn) => { const list = loadProfiles(); const p = list.find(x => x.id === pid); fn(p); saveProfiles(list); return p; };
const off = (dir, f) => { fs.renameSync(path.join(dir, f), path.join(dir, f + '.disabled')); return f; };

// Returns { message, profile? } - profile is set when settings changed so the UI can refresh.
async function applyFix(pid, action, log = () => {}) {
  const p = getProfile(pid);
  const mods = path.join(instDir(pid), 'mods');
  switch (action) {
    case 'ram': {
      const cap = Math.max(2, Math.floor(os.totalmem() / 2 ** 30) - 2);
      if (p.ramGB >= cap) return { message: `Already at the ${cap} GB maximum for this PC` };
      const n = patch(pid, x => { x.ramGB = Math.min(cap, (+x.ramGB || 4) + 2); x.autoRam = false; });
      return { message: `RAM set to ${n.ramGB} GB`, profile: n };
    }
    case 'lowram': {
      const n = patch(pid, x => { x.ramGB = Math.max(2, Math.min(+x.ramGB || 4, Math.floor(os.totalmem() / 2 ** 30 / 2))); x.autoRam = false; });
      return { message: `RAM set to ${n.ramGB} GB`, profile: n };
    }
    case 'java': return { message: 'Using automatic Java', profile: patch(pid, x => { x.javaPath = ''; }) };
    case 'gpu': applyPreset(pid, 'performance'); return { message: 'Max FPS preset applied' };
    case 'conflicts': { const l = resolveConflicts(pid); return { message: `Disabled ${l.length} conflicting mod${l.length === 1 ? '' : 's'}` }; }
    case 'dups': { const r = require('./dedupe').cleanDuplicates(pid, 'mod'); return { message: `Removed ${Array.isArray(r) ? r.length : r?.removed?.length ?? 0} duplicate file(s)` }; }
    case 'deps': {
      const done = [];
      let jars = []; try { jars = fs.readdirSync(mods).filter(f => f.endsWith('.jar')); } catch { /* none */ }
      for (const j of jars) { let k; try { k = jarKind(path.join(mods, j)); } catch { continue; } if (p.loader !== 'vanilla' && !compatible(k, p.loader)) done.push(off(mods, j)); }
      if (p.loader === 'fabric' && !jars.some(j => /fabric-api/i.test(j))) { try { if (await installContent('fabric-api', 'mod', p, log)) done.push('Fabric API installed'); else done.push('No Fabric API build for ' + p.mc); } catch (e) { log(e.message); } }
      return { message: done.length ? done.join(', ') : 'Nothing to fix automatically - check the report' };
    }
    case 'suspects': {
      const { text } = analyzeCrash(pid);
      const l = suspectJars(pid, text).map(j => off(mods, j));
      return { message: l.length ? `Disabled: ${l.join(', ')}` : 'No suspect mods found' };
    }
    default: throw new Error('Unknown fix');
  }
}

module.exports = { applyFix };
