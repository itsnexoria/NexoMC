// Shared app state. `nexo` is injected by the preload script.
export const S = {
  profiles: [], cur: null,
  acct: { list: [], active: null },
  running: false,
  count: 0,
  clients: [],
  queue: 0,
  sys: { totalGB: 8, cpus: 1, root: '' },
  versions: [], settings: {}, stats: {}, ctype: 'mod'
};

// Render callbacks, filled in by app.js so views never import each other.
export const hooks = {};

export const cur = () => S.profiles.find(p => p.id === S.cur);

let timer;
let dirty = false;
export const persist = () => {
  clearTimeout(timer);
  dirty = true;
  timer = setTimeout(() => { dirty = false; nexo.saveProfiles(S.profiles); }, 300);
};

export const cancelPersist = () => { clearTimeout(timer); dirty = false; };

// Don't lose an edit made right before the window closes.
addEventListener('beforeunload', () => { if (dirty) nexo.saveProfiles(S.profiles); });

const dark = matchMedia('(prefers-color-scheme: dark)');
export const applyMode = () => {
  const m = S.settings.mode || 'dark';
  document.documentElement.dataset.mode = m === 'auto' ? (dark.matches ? 'dark' : 'light') : m;
};
dark.addEventListener('change', () => applyMode());

// Recognise existing Orbit and legacy red defaults without changing custom accents.
export function palette() {
  const { accent, accent2 } = S.settings;
  if (!accent || (accent === '#c4a6ff' && accent2 === '#9c94ff') ||
      (accent === '#ff2d3d' && accent2 === '#ff7a45')) return ['#ef233c', '#ff4655'];
  return [accent, accent2 || accent];
}

export const applyAccent = () => {
  applyMode();
  document.body.classList.toggle('calm', S.settings.effects === false);
  document.body.classList.toggle('glass', S.settings.glass !== false);
  const r = document.documentElement.style;
  const [accent, secondary] = palette();
  const [red, green, blue] = [1, 3, 5].map(i => parseInt(accent.slice(i, i + 2), 16));
  r.setProperty('--button-ink', red * .299 + green * .587 + blue * .114 > 155 ? '#10121c' : '#fff');
  r.setProperty('--acc', accent);
  r.setProperty('--acc2', secondary);
  hooks.fxColor && hooks.fxColor(accent);
};
