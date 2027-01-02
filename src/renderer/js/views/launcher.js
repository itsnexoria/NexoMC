import { preferences } from './preferences.js';
import { $, h, toggle, icon, toast, errMsg } from '../ui.js';
import { S, hooks, applyAccent, palette } from '../state.js';
import { LANGS } from '../i18n.js';
import { openWizard } from '../wizard.js';

const THEMES = [['Crimson', '#ef233c', '#ff4655'], ['Orbit', '#c4a6fe', '#9c94ff'], ['Ember', '#ff7a45', '#ffc933'], ['Gold', '#ffc933', '#ff9a3d'], ['Emerald', '#2ee59d', '#22b8ff'],
  ['Mint', '#3df5c0', '#4ade80'], ['Ocean', '#22b8ff', '#8b5cf6'], ['Cyan', '#00e5ff', '#2979ff'], ['Violet', '#8b5cf6', '#ff4fa3'], ['Pink', '#ff4fa3', '#ff7a45'],
  ['Sunset', '#ff5e62', '#ff9966'], ['Lime', '#b6ff3d', '#2ee59d'], ['Mono', '#e8e8f0', '#9a9aaa']];
const MODES = [['dark', 'Dark', 'moon'], ['light', 'Light', 'sun'], ['auto', 'System', 'monitor']];

export const onShow = () => { if ($('#t-launcher').dataset.section === 'storage') renderStorage(); };   // walking the folders is slow: only while visible

export function render() {
  const root = $('#t-launcher'); root.replaceChildren();
  const set = async (k, v) => { S.settings = await nexo.saveSettings({ ...S.settings, [k]: v }); applyAccent(); };
  const theme = (a, b) => nexo.saveSettings({ ...S.settings, accent: a, accent2: b }).then(s => { S.settings = s; applyAccent(); render(); });

  root.append(
    h('div', { class: 'card' }, h('h3', {}, icon('palette'), 'Theme'),
      h('div', { class: 'theme-preview' }, h('img', {src:'assets/mark.svg', alt:''}), h('b', {}, 'NEXO', h('em', {}, 'MC')), h('span', {}, icon('play',14), 'PLAY')),
      h('div', { class: 'seg' }, MODES.map(([k, l, ic]) => h('button', { class: (S.settings.mode || 'dark') === k ? 'on' : '', onclick: () => set('mode', k).then(render) }, icon(ic), l))),
      toggle('Frosted glass', S.settings.glass !== false, v => set('glass', v)),
      h('div', { class: 'swatches' }, THEMES.map(([n, a, b]) =>
        h('button', { class: 'theme' + (palette()[0] === a ? ' on' : ''), title: n, 'aria-pressed':String(palette()[0] === a), style: `background:linear-gradient(135deg,${a},${b})`, onclick: () => theme(a, b) }))),
      h('label', { class: 'field custom-accent' }, 'Custom accent color',
        h('input', { type: 'color', value: palette()[0], onchange: e => theme(e.target.value, e.target.value) }))),

    h('div', { class: 'card' }, h('h3', {}, icon('wrench'), 'Behavior'),
      toggle('Animated ember background', S.settings.effects !== false, v => set('effects', v)),
      toggle('Minimize launcher while the game runs', S.settings.minimizeOnLaunch, v => set('minimizeOnLaunch', v)),
      toggle('Offline mode (use cached data only)', S.settings.offlineMode, v => set('offlineMode', v), 'Mod lists, versions and news come from the last time they were loaded. Downloads still need internet'),
      toggle('Monitor my servers', S.settings.serverMonitor !== false, v => set('serverMonitor', v), 'Pings saved servers every 5 minutes for the status charts'),
      toggle('Keep running in the system tray when closed', S.settings.closeToTray, v => set('closeToTray', v), 'Right-click the tray icon to quick-launch any profile'),
      toggle('Check for launcher updates automatically', S.settings.autoUpdate !== false, v => set('autoUpdate', v), 'Installed builds only. Updates install when you quit.'),
      toggle('Show snapshots in the version list', S.settings.snapshots, async v => {
        await set('snapshots', v); S.versions = await nexo.versions(); hooks.settings();
      })),

    h('div', { class: 'card', id: 'storage' }, h('h3', {}, icon('hard-drive'), 'Java & versions'), h('small', { class: 'muted' }, 'Loading...')),

    h('div', { class: 'card' }, h('h3', {}, icon('languages'), 'Language'),
      h('div', { class: 'row' },
        h('select', { class: 'input', onchange: async e => { await set('lang', e.target.value); location.reload(); } },
          Object.entries(LANGS).map(([k, l]) => h('option', { value: k, selected: (S.settings.lang || 'en') === k }, l))),
        h('button', { class: 'btn ghost sm', title: 'Translation files are .json: { "English text": "Your text" }', onclick: () => nexo.openLangFolder() }, icon('folder'), 'Language folder')),
      h('small', { class: 'muted' }, 'Add your own language: put a code.json file (English text -> your text) in the language folder and restart.')),

    h('div', { class: 'card' }, h('h3', {}, icon('message-circle'), 'Discord Rich Presence'),
      toggle('Show what I am playing on Discord', S.settings.discordRpc, async v => { await set('discordRpc', v); nexo.applyDiscord(); }),
      toggle('Show the server I am on', S.settings.discordShowServer !== false, async v => { await set('discordShowServer', v); nexo.applyDiscord(); }),
      toggle('Show player count and server icon (looks up the server online)', S.settings.discordLookup !== false, async v => { await set('discordLookup', v); nexo.applyDiscord(); }),
      toggle('Show my username and head', S.settings.discordShowName !== false, async v => { await set('discordShowName', v); nexo.applyDiscord(); }),
      toggle('Show "Get NexoMC" button', S.settings.discordButtons !== false, async v => { await set('discordButtons', v); nexo.applyDiscord(); }),
      h('label', { class: 'field' }, 'Discord application ID',
        h('input', { class: 'input', value: S.settings.discordId || '', placeholder: '18-19 digit ID from discord.com/developers/applications',
          onchange: async e => { await set('discordId', e.target.value.trim()); nexo.applyDiscord(); toast('Saved', 'ok'); } })),
      h('small', { class: 'muted' }, 'Create a free application at discord.com/developers, copy its Application ID here. Upload an image named "logo" under Rich Presence > Art Assets to show the icon.')),

    h('div', { class: 'card' }, h('h3', {}, icon('keyboard'), 'Keyboard shortcuts'),
      h('p', { class: 'muted' }, 'Ctrl+K command palette - Ctrl+Enter play / stop - Ctrl+1..9 switch tabs')),

    h('div', { class: 'card' }, h('h3', {}, icon('info'), 'About'),
      h('button', { class: 'btn ghost sm', onclick: openWizard }, icon('rocket'), 'Run setup again'),
      h('p', { class: 'muted' }, `NexoMC ${S.sys.version}`),
      h('p', { class: 'muted' }, `Data folder: ${S.sys.root}`),
      h('p', { class: 'muted' }, `${S.sys.cpus} CPU threads - ${S.sys.totalGB} GB RAM`)));
  preferences(root, key => { if (key === 'storage') renderStorage(); });
}
const mb = n => n > 1e9 ? (n / 1e9).toFixed(1) + ' GB' : Math.round(n / 1e6) + ' MB';
async function renderStorage() {
  const box = $('#storage'); if (!box) return;
  let info; try { info = await nexo.storageInfo(); } catch (e) { box.lastChild.textContent = errMsg(e); return; }
  if (!info || !info.javas) return;
  const act = (fn, msg) => async () => { try { await fn(); toast(msg, 'ok'); } catch (e) { toast(errMsg(e), 'err'); } renderStorage(); };
  const row = (title, meta, btns) => h('div', { class: 'item' }, h('div', { class: 'grow' }, h('b', {}, title), h('small', { class: 'muted' }, meta)), ...btns);
  box.replaceChildren(h('h3', {}, icon('hard-drive'), 'Java & versions'),
    ...info.javas.map(j => row(`Java ${j.major}`, `${j.ready ? mb(j.size) : 'not downloaded'}${j.usedBy.length ? ' - used by ' + j.usedBy.join(', ') : ''}`,
      [j.ready ? h('button', { class: 'btn ghost sm', onclick: act(() => nexo.removeJava(j.major), `Java ${j.major} removed`) }, icon('trash-2'), 'Remove')
        : h('button', { class: 'btn ghost sm', onclick: act(() => nexo.prepareJava(j.major), `Java ${j.major} ready`) }, icon('download'), 'Download')])),
    ...info.versions.map(v => row(`Minecraft ${v.id}`, `${mb(v.size)}${v.usedBy.length ? ' - used by ' + v.usedBy.join(', ') : ' - unused'}`,
      [h('button', { class: 'btn ghost sm', onclick: act(() => nexo.removeVersion(v.id), `${v.id} removed (re-downloads on next launch)`) }, icon('trash-2'), 'Remove')])),
    !info.javas.length && !info.versions.length ? h('small', { class: 'muted' }, 'Nothing downloaded yet - it is fetched automatically on first launch.') : '');
}
