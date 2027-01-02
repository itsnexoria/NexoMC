// First-run setup: look, account, profile, import.
import { h, icon, toast, errMsg } from './ui.js';
import { S, hooks, persist, applyAccent, palette } from './state.js';

const THEMES = [['#ef233c', '#ff4655'], ['#c4a6fe', '#9c94ff'], ['#ffc933', '#ff9a3d'], ['#2ee59d', '#22b8ff'], ['#22b8ff', '#8b5cf6'], ['#8b5cf6', '#ff4fa3'], ['#ff4fa3', '#ff7a45']];
const save = async patch => { S.settings = await nexo.saveSettings({ ...S.settings, ...patch }); applyAccent(); };

export async function maybeStartWizard() {
  if (S.settings.onboarded) return;
  const existing = (S.acct?.list?.length || 0) > 0 || Object.keys(S.stats || {}).length > 0;
  if (existing) return save({ onboarded: true });
  openWizard();
}

export function openWizard() {
  let step = 0, detected = [];
  const data = { name: '', mc: S.profiles[0]?.mc || '1.21.11', loader: S.profiles[0]?.loader || 'fabric' };
  const ov = h('div', { class: 'overlay wiz' });
  const card = h('div', { class: 'modal wizcard' });
  ov.append(card); document.body.append(ov);
  nexo.detectImport().then(d => { detected = Array.isArray(d) ? d : []; }).catch(() => {});

  const finish = async (goImport) => {
    await save({ onboarded: true });
    ov.remove(); hooks.all();
    if (goImport) document.querySelector('#tabs button[data-t=import]')?.click();
  };
  const dots = () => h('div', { class: 'dots' }, [0, 1, 2, 3].map(i => h('i', { class: i === step ? 'on' : '' })));
  const nav = (next, label = 'Next', back = true) => h('div', { class: 'row end' },
    h('button', { class: 'btn ghost', onclick: () => finish(false) }, 'Skip setup'),
    back && step > 0 ? h('button', { class: 'btn ghost', onclick: () => { step--; draw(); } }, 'Back') : '',
    h('button', { class: 'btn', onclick: next }, label));

  const steps = [
    () => [h('h2', {}, 'Welcome to NexoMC'), h('p', { class: 'muted' }, 'Quick setup - about a minute. Pick a look first.'),
      h('div', { class: 'row wrap' }, THEMES.map(([a, b]) => h('button', { class: 'theme' + (palette()[0] === a ? ' on' : ''), style: `background:linear-gradient(135deg,${a},${b})`, onclick: async () => { await save({ accent: a, accent2: b }); draw(); } }))),
      h('div', { class: 'seg' }, [['dark', 'Dark'], ['light', 'Light']].map(([k, l]) => h('button', { class: (S.settings.mode || 'dark') === k ? 'on' : '', onclick: async () => { await save({ mode: k }); draw(); } }, l))),
      nav(() => { step++; draw(); }, 'Next', false)],

    () => {
      const name = h('input', { class: 'input', placeholder: 'Offline username (3-16 letters, numbers, _)', maxlength: 16, value: data.name });
      return [h('h2', {}, 'Account'), h('p', { class: 'muted' }, 'Play offline with any name, or sign in with Microsoft for premium servers.'),
        h('div', { class: 'row' }, name, h('button', { class: 'btn', onclick: async () => {
          try { S.acct = await nexo.addOffline(name.value.trim()); data.name = name.value.trim(); hooks.side(); toast('Offline account added', 'ok'); step++; draw(); } catch (e) { toast(errMsg(e), 'err'); }
        } }, 'Use offline')),
        h('button', { class: 'btn ghost', onclick: async () => { try { S.acct = await nexo.login(); hooks.side(); toast('Signed in', 'ok'); step++; draw(); } catch (e) { toast('Login failed: ' + errMsg(e), 'err'); } } }, icon('user'), 'Sign in with Microsoft'),
        nav(() => { step++; draw(); }, 'Skip')];
    },

    () => {
      const sel = h('select', { class: 'input' }, (S.versions?.length ? S.versions : [data.mc]).slice(0, 60).map(v => h('option', { value: v, selected: v === data.mc }, v)));
      const ld = h('select', { class: 'input' }, ['fabric', 'quilt', 'forge', 'vanilla'].map(l => h('option', { value: l, selected: l === data.loader }, l)));
      return [h('h2', {}, 'First profile'), h('p', { class: 'muted' }, 'Fabric with the performance mods is the best choice for max FPS. RAM and Java are set up automatically.'),
        h('div', { class: 'row' }, h('label', { class: 'field' }, 'Minecraft version', sel), h('label', { class: 'field' }, 'Loader', ld)),
        nav(() => {
          const p = S.profiles[0]; data.mc = sel.value; data.loader = ld.value;
          if (p) { p.mc = data.mc; p.loader = data.loader; p.name = `${data.loader === 'vanilla' ? 'Vanilla' : data.loader[0].toUpperCase() + data.loader.slice(1)} ${data.mc}`; persist(); hooks.all(); }
          step++; draw();
        })];
    },

    () => [h('h2', {}, 'Bring your stuff'), h('p', { class: 'muted' }, detected.length
      ? `Found ${detected.map(d => d.label).join(' and ')}. Import your settings, mods, packs and worlds now?`
      : 'No TLauncher or .minecraft folder found automatically. You can still import from any folder later.'),
      h('div', { class: 'row end' },
        h('button', { class: 'btn ghost', onclick: () => finish(false) }, 'Not now'),
        h('button', { class: 'btn', onclick: () => finish(true) }, detected.length ? 'Import' : 'Browse...'))]
  ];

  function draw() { card.replaceChildren(...steps[step](), dots()); }
  draw();
}
