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

export const applyAccent = () => {
  applyMode();
  document.body.classList.toggle('calm', S.settings.effects === false);
  const r = document.documentElement.style;
  r.setProperty('--acc', S.settings.accent || '#ff2d3d');
  r.setProperty('--acc2', S.settings.accent2 || '#ff7a45');
  hooks.fxColor && hooks.fxColor(S.settings.accent || '#ff2d3d');
};
