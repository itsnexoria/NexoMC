import { $, h, icon, toast, errMsg } from './ui.js';
import { S, hooks, applyAccent } from './state.js';
import * as sidebar from './views/sidebar.js';
import * as play from './views/play.js';
import * as content from './views/content.js';
import * as packs from './views/packs.js';
import * as news from './views/news.js';
import * as motion from './motion.js';
import { startFx, setFxColor } from './fx.js';
import { openPalette } from './palette.js';
import * as library from './views/library.js';
import * as importer from './views/import.js';
import * as settings from './views/settings.js';
import * as launcher from './views/launcher.js';
import * as consoleView from './views/console.js';
import { initLang, translateStatic, tr } from './i18n.js';
import { openSkin } from './skin.js';
import { maybeStartWizard } from './wizard.js';
import * as stats from './views/stats.js';
import { initA11y } from './a11y.js';

const TABS = [
  ['play', 'Play', 'home'], ['content', 'Content', 'puzzle'], ['packs', 'Modpacks', 'box'], ['library', 'Library', 'image'], ['stats', 'Stats', 'bar-chart'], ['import', 'Import', 'download'], ['settings', 'Settings', 'sliders'],
  ['launcher', 'Launcher', 'rocket'], ['console', 'Console', 'terminal']
];

hooks.side = sidebar.render;
hooks.fxColor = setFxColor;
hooks.play = play.render;
hooks.settings = settings.render;
hooks.all = () => {
  if (S.settings.lastProfile !== S.cur) nexo.saveSettings({ ...S.settings, lastProfile: S.cur }).then(v => { S.settings = v; });
  sidebar.render(); play.render(); settings.render(); launcher.render();
  if (shown === S.cur) content.renderInstalled();
  // the open tab may still show the previous profile
  if (shown !== S.cur) { shown = S.cur; VIEWS[$('.tab.on').id.slice(2)]?.onShow(); }
};
let shown = null;
const VIEWS = { content, packs, library, stats, import: importer, console: consoleView };

function mountTabs() {
  const nav = $('#tabs');
  for (const [id, label, ic] of TABS)
    nav.append(h('button', { 'data-t': id, title: label, class: id === 'play' ? 'on' : '', onclick: () => show(id) }, icon(ic), h('span', { class: 'tl', title: label }, label)));
}

function show(id) {
  sidebar.closeManager();
  document.body.classList.toggle('inside', id !== 'play');

  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === id));
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.id === 't-' + id));
  if (id === 'play') { $('#t-play').scrollTop = 0; document.body.classList.remove('details'); }
  const head = $('#pagehead');
  head.hidden = id === 'play';
  const [, label, glyph] = TABS.find(t => t[0] === id);
  head.replaceChildren(icon(glyph), tr(label));
  play.onShow();
  motion.enter($('#t-' + id));
  (id === 'launcher' ? launcher : VIEWS[id])?.onShow();
}

const boot = (pct, msg) => { const s = $('#splash'); if (s) { s.style.setProperty('--p', pct + '%'); $('#splashmsg').textContent = tr(msg); } };
addEventListener('unhandledrejection', e => { e.preventDefault(); toast(errMsg(e.reason), 'err'); });

(async () => {
 try {
  boot(20, 'Loading your profiles');
  [S.profiles, S.acct, S.sys, S.settings, S.stats] = await Promise.all([
    nexo.getProfiles(), nexo.accounts(), nexo.sysInfo(), nexo.getSettings(), nexo.getStats()
  ]);
  S.cur = (S.profiles.find(p => p.id === S.settings.lastProfile) || S.profiles[0]).id;
  shown = S.cur;
  applyAccent();
  boot(55, 'Applying your theme');
  await initLang(S.settings.lang || 'en');
  translateStatic();
  boot(75, 'Building the launcher');

  $('.tb-hint').prepend(icon('search', 15));
  $('.tb-hint').onclick = () => openPalette(actions());
  mountTabs();
  sidebar.mount();
  play.mount($('#t-play'), () => show('settings'));
  content.mount($('#t-content'));
  news.mount($('#t-play'));
  packs.mount($('#t-packs'));
  library.mount($('#t-library'));
  consoleView.mount($('#t-console'));
  stats.mount($('#t-stats'));
  initA11y();
  play.bindEvents();
  let windowActive = true;
  const idle = () => {
    const paused = !windowActive || document.hidden || !document.hasFocus();
    if (paused === document.body.classList.contains('idle')) return;
    document.body.classList.toggle('idle', paused);
    if (paused) {
      document.querySelectorAll('.bit').forEach(bit => bit.getAnimations().forEach(a => a.finish()));
      document.querySelector('.hero-body').getAnimations().forEach(a => a.finish());
    }
    window.dispatchEvent(new Event(paused ? 'nexo-pause' : 'nexo-resume'));
  };
  nexo.onActive(active => { windowActive = active; idle(); });
  addEventListener('focus', idle);
  addEventListener('blur', idle);
  document.addEventListener('visibilitychange', idle);
  idle();
  hooks.all();
  motion.mount();

  startFx($('#fx'), () => S.settings.effects !== false);
  $('#wmin').append(icon('minus')); $('#wmax').append(icon('maximize-2')); $('#wclose').append(icon('x'));
  $('#wmin').onclick = () => nexo.minimize();
  $('#wmax').onclick = () => nexo.maximize();
  $('#wclose').onclick = () => nexo.close();

  nexo.versions().then(v => { S.versions = v; settings.render(); });
  maybeStartWizard();
  boot(100, 'Ready');
 } catch (e) {
  toast('Startup error: ' + errMsg(e), 'err');
 } finally {
  const sp = $('#splash');
  // let the blocks finish landing even when startup is instant
  if (sp) setTimeout(() => { sp.classList.add('out'); setTimeout(() => sp.remove(), 500); }, Math.max(150, 1100 - performance.now()));
 }
})();

const actions = () => [
  ...TABS.map(([id, l]) => ({ label: 'Go to ' + l, hint: 'tab', run: () => show(id) })),
  { label: 'Play', hint: 'Ctrl+Enter', run: () => play.play() },
  ...(S.running ? [{ label: 'Stop game', hint: 'all clients', run: () => nexo.stop() }] : []),
  ...S.profiles.map(p => ({ label: 'Switch to ' + p.name, hint: `${p.loader} ${p.mc}`, run: () => { S.cur = p.id; hooks.all(); } })),
  { label: 'Open game folder', hint: 'folder', run: () => nexo.openFolder(S.cur) },
  { label: 'Open skin and cape picker', hint: 'account', run: openSkin },
  { label: 'Switch light / dark mode', hint: 'theme', run: async () => { S.settings = await nexo.saveSettings({ ...S.settings, mode: document.documentElement.dataset.mode === 'light' ? 'dark' : 'light' }); applyAccent(); launcher.render(); } },
  { label: 'Open screenshots', hint: 'library', run: () => show('library') },
  { label: 'Toggle animated background', hint: 'effects', run: async () => { S.settings = await nexo.saveSettings({ ...S.settings, effects: S.settings.effects === false }); applyAccent(); launcher.render(); } }
];

addEventListener('keydown', e => {
  if (!e.ctrlKey) return;
  if (e.key === 'k') { e.preventDefault(); openPalette(actions()); }
  else if (e.key === 'Enter') { e.preventDefault(); play.play(); }
  else if (/^[1-9]$/.test(e.key)) show(TABS[+e.key - 1][0]);
});
