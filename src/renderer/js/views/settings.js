import { preferences } from './preferences.js';
import { $, h, icon, toast, toggle, errMsg, confirmBox } from '../ui.js';
import { S, hooks, cur, persist } from '../state.js';
import { removeProfile } from './profileActions.js';

export function render() {
  const p = cur(); const root = $('#t-settings'); if (!p) return;
  root.replaceChildren();

  let refresh;
  const upd = () => {
    sync(); persist();
    clearTimeout(refresh);
    refresh = setTimeout(() => { if (p === cur()) { hooks.side(); hooks.play(); } }, 120);
  };
  const text = (k, label, type = 'text', ph = '') => h('label', { class: 'field' }, label,
    h('input', { class: 'input', type, value: p[k], placeholder: ph, oninput: e => { p[k] = type === 'number' ? +e.target.value : e.target.value; upd(); } }));
  const select = (k, label, opts) => h('label', { class: 'field' }, label,
    h('select', { class: 'input', onchange: e => { p[k] = e.target.value; upd(); } },
      opts.map(([v, l]) => h('option', { value: v, selected: v === p[k] }, l))));

  const versions = [...new Set([p.mc, ...S.versions.slice(0, 80)])].map(v => [v, v]);
  const ramLbl = h('span', { class: 'pill' }, p.ramGB + ' GB');
  const ram = h('input', {
    type: 'range', min: 1, max: Math.max(4, S.sys.totalGB - 2), value: p.ramGB,
    oninput: e => { p.ramGB = +e.target.value; ramLbl.textContent = p.ramGB + ' GB'; upd(); }
  });
  const tg = (k, label, hint) => toggle(label, p[k], v => { p[k] = v; upd(); }, hint);

  const identity = h('div', { class: 'identity' }, h('span', {class: 'pdot ' + p.loader}), h('div', {}, h('b', {}), h('small', {})));
  const sync = () => {
    identity.firstChild.className = 'pdot ' + p.loader;
    identity.firstChild.style.backgroundColor = p.color || '';
    $('b', identity).textContent = p.name;
    $('small', identity).textContent = [p.loader, p.mc, p.ramGB + ' GB'].join('  ·  ');
  };
  sync();
  root.append(
    h('div', { class: 'card' }, h('h3', {}, icon('settings'), 'General'), identity,
      h('div', { class: 'grid2' }, text('name', 'Profile name'), select('mc', 'Minecraft version', versions)),
      h('div', { class: 'grid2' }, select('loader', 'Mod loader', [['fabric', 'Fabric'], ['quilt', 'Quilt'], ['forge', 'Forge'], ['vanilla', 'Vanilla']]),
      text('loaderVersion', 'Loader version (blank = latest)')), colorField(p, upd)),

    h('div', { class: 'card' }, h('h3', {}, icon('zap'), 'Performance'),
      h('label', { class: 'field' }, h('div', { class: 'card-head' }, h('span', {}, `Memory (system: ${S.sys.totalGB} GB)`), ramLbl), ram),
      h('div', { class: 'grid2' },
        select('gc', 'Garbage collector', [['g1', 'G1GC - balanced'], ['zgc', 'Generational ZGC - lowest stutter (6 GB+)']]),
        text('jvmArgs', 'Extra JVM arguments', 'text', '-Dexample=1')),
      tg('perfMods', 'Auto-install FPS mods', 'Fabric: Sodium, Lithium, FerriteCore, ImmediatelyFast, ModernFix, Krypton, EntityCulling. Forge: Embeddium, FerriteCore, ModernFix, ImmediatelyFast'),
      tg('optimizedOptions', 'Optimized default options.txt', 'Applied on first launch only')),

    h('div', { class: 'card' }, h('h3', {}, icon('gamepad-2'), 'Game window & look'),
      h('div', { class: 'grid2' }, text('width', 'Width', 'number'), text('height', 'Height', 'number')),
      tg('fullscreen', 'Fullscreen'),
      tg('menuTheme', 'NexoMC menu theme', 'Custom title screen, panorama, buttons and splash texts (installed as a resource pack)'),
      text('javaPath', 'Custom Java path', 'text', 'Leave empty to use the automatic Java')),

    tuneCard(p, tg), presetsCard(p), healthCard(p),
    h('div', { class: 'card profile-actions' }, h('h3', {}, icon('folder'), 'Profile tools'),
      h('button', { class: 'btn ghost', onclick: () => nexo.openFolder(p.id) }, icon('folder'), 'Open folder'),
      h('button', { class: 'btn ghost', onclick: async () => {
        const c = await nexo.cloneProfile(p.id); S.profiles.push(c); S.cur = c.id; persist(); hooks.all(); toast('Profile cloned', 'ok');
      } }, icon('copy'), 'Clone'),
      h('button', { class: 'btn ghost', onclick: async () => { if (await nexo.exportProfile(p)) toast('Profile exported', 'ok'); } }, icon('upload'), 'Export settings only'),
      h('button', { class: 'btn ghost', title: 'Everything in one file: settings, mods, configs, packs', onclick: () => exportBundle(p) }, icon('archive'), 'Export bundle'),
      h('button', { class: 'btn ghost', title: 'Share as a Modrinth modpack', onclick: e => exportMr(p, e.currentTarget) }, icon('box'), 'Export .mrpack'),
      h('button', { class: 'btn ghost danger', onclick: () => removeProfile(p) }, icon('trash'), 'Delete profile')));
  preferences(root);
}

const COLORS = ['', '#ff2d3d', '#ff7a45', '#ffc933', '#2ee59d', '#22b8ff', '#8b5cf6', '#ff4fa3'];
function colorField(p, upd) {
  return h('div', { class: 'field' }, 'Profile color',
    h('div', { class: 'row' }, COLORS.map(c => h('button', {
      class: 'sw' + ((p.color || '') === c ? ' on' : ''), style: c ? `background:${c}` : '', title: c || 'none',
      onclick: e => { p.color = c; upd(); e.target.parentNode.querySelectorAll('.sw').forEach(x => x.classList.toggle('on', x === e.target)); }
    }))));
}

function presetsCard(p) {
  const go = async name => {
    try { await nexo.applyPreset(p.id, name); toast(`${name} preset applied to options.txt`, 'ok'); }
    catch (e) { toast(errMsg(e), 'err'); }
  };
  return h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('h3', {}, icon('sparkles'), 'Graphics presets'), h('small', { class: 'muted' }, 'Rewrites render distance, particles, VSync and more')),
    h('div', { class: 'grid3' },
      [['performance', 'Max FPS', 'Render 6, no shadows or clouds'], ['balanced', 'Balanced', 'Render 10, fancy graphics'], ['quality', 'Quality', 'Render 16, fabulous graphics']]
        .map(([k, t, d]) => h('button', { class: 'preset', onclick: () => go(k) }, h('b', {}, icon(k === 'performance' ? 'zap' : k === 'balanced' ? 'layers' : 'sparkles'), t), h('small', {}, d)))));
}

function healthCard(p) {
  const box = h('div', { class: 'list' });
  const run = async btn => {
    btn.disabled = true; box.replaceChildren(h('div', { class: 'empty' }, 'Checking...'));
    try {
      const res = await nexo.doctor(p.id); box.replaceChildren();
      for (const r of res)
        box.append(h('div', { class: 'item' }, h('div', { class: 'dot ' + ({ ok: 'on', bad: 'no', warn: 'warn' }[r.level]) }),
          h('div', { class: 't' }, h('b', {}, r.title), r.detail ? h('small', { style: 'white-space:normal' }, r.detail) : null)));
      const cf = await nexo.findConflicts(p.id);
      if (cf.length) box.append(h('div', { class: 'item' }, h('div', { class: 'dot warn' }),
        h('div', { class: 't' }, h('b', {}, `${cf.length} conflicting mod${cf.length === 1 ? '' : 's'}`), h('small', { style: 'white-space:normal' }, cf.map(c => `${c.file} (${c.reason})`).join('; '))),
        h('button', { class: 'btn sm', onclick: async () => { const l = await nexo.fixConflicts(p.id); toast(`Disabled ${l.length} mod(s) - re-enable them in Content`, 'ok'); run(btn); } }, icon('wand-sparkles'), 'Disable')));
    } catch (e) { box.replaceChildren(h('div', { class: 'empty' }, errMsg(e))); }
    btn.disabled = false;
  };
  const btn = h('button', { class: 'btn ghost sm', onclick: () => run(btn) }, icon('refresh'), 'Run check');
  return h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h3', {}, icon('heart-pulse'), 'Health check'), btn), box);
}

async function exportMr(p, btn) {
  btn.disabled = true; toast('Building modpack...');
  try {
    const r = await nexo.exportPack(p.id);
    if (r) toast(`Exported: ${r.matched} files from Modrinth, ${r.bundled} bundled`, 'ok');
  } catch (e) { toast(errMsg(e), 'err'); }
  btn.disabled = false;
}

function tuneCard(p, tg) {
  const box = h('div', { class: 'list' });
  const load = async () => {
    try {
      const t = await nexo.tunePreview(p.id);
      box.replaceChildren(
        ...t.notes.map(n => h('div', { class: 'item' }, h('div', { class: 'dot on' }), h('div', { class: 't' }, h('b', {}, n)))),
        h('div', { class: 'item' }, h('div', { class: 'dot ' + (p.ramGB < t.recommendedGB ? 'warn' : 'on') }),
          h('div', { class: 't' }, h('b', {}, `Recommended memory: ${t.recommendedGB} GB`), h('small', {}, `You have ${p.ramGB} GB set${p.autoRam ? ' (auto)' : ''}. This PC: ${t.cores} threads, ${t.totalGB} GB RAM.`)),
          p.ramGB !== t.recommendedGB && !p.autoRam ? h('button', { class: 'btn sm', onclick: () => { p.ramGB = t.recommendedGB; persist(); hooks.side(); hooks.play(); hooks.settings(); } }, 'Apply') : null),
        h('details', { class: 'muted' }, h('summary', {}, 'JVM flags that will be used'), h('pre', { class: 'rep' }, t.flags.join('\n'))));
    } catch (e) { box.replaceChildren(h('div', { class: 'empty' }, errMsg(e))); }
  };
  load();
  return h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h3', {}, icon('gauge'), 'Pre-launch auto-tune'), h('button', { class: 'btn ghost sm', onclick: load }, icon('refresh'), 'Re-check')),
    tg('autoTune', 'Auto-tune JVM flags on every launch', 'Picks the garbage collector and heap flags from your CPU threads, RAM and mod count'),
    tg('autoRam', 'Also choose RAM automatically', 'Uses the recommended memory instead of the slider'),
    tg('autoBackup', 'Back up worlds before launch', 'Keeps the last 5 backups per world, only when the world changed'),
    tg('autoConflicts', 'Disable conflicting mods before launch', 'e.g. OptiFine next to Sodium/Iris. Files are renamed to .disabled, never deleted'),
    box);
}

async function exportBundle(p) {
  const ok = await confirmBox('Export bundle', 'Creates one .nexopack file with this profile and its mods, configs, resource packs, shaders and options.', { okLabel: 'Export', danger: false, checkbox: 'Include worlds (can be very large)' });
  if (!ok) return;
  try { const r = await nexo.exportBundle(p.id, ok.checked); if (r) toast(`Exported (${(r.size / 1048576).toFixed(1)} MB)`, 'ok'); }
  catch (e) { toast(errMsg(e), 'err'); }
}
