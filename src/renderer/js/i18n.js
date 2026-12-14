// Tiny translation layer: every English UI string is looked up in the active dictionary (missing = English).
import { BUILTIN } from './lang.js';

export const LANGS = { en: 'English', es: 'Español', pt: 'Português', fr: 'Français', de: 'Deutsch', af: 'Afrikaans' };
let dict = {};
export let code = 'en';
export const seen = new Set();   // every string looked up (used by tests to find untranslated text)

export const tr = s => { if (typeof s !== 'string') return s; seen.add(s); return dict[s] || s; };

// Built-in dictionaries + any .json files in the data/lang folder (so people can add their own language).
export async function initLang(c) {
  let extra = [];
  try { extra = await nexo.languages(); } catch { /* optional */ }
  for (const x of extra) { BUILTIN[x.code] = { ...(BUILTIN[x.code] || {}), ...x.dict }; if (!LANGS[x.code]) LANGS[x.code] = x.dict.__name || x.code; }
  code = BUILTIN[c] ? c : 'en';
  dict = BUILTIN[code] || {};
  document.documentElement.lang = code;
}

// Translates the static text in index.html (sidebar, titlebar) once.
export function translateStatic(root = document) {
  if (code === 'en') return;
  for (const el of root.querySelectorAll('[placeholder],[title]')) {
    for (const a of ['placeholder', 'title']) if (el.hasAttribute(a)) el.setAttribute(a, tr(el.getAttribute(a)));
  }
  const w = document.createTreeWalker(root.body || root, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const t = n.nodeValue.trim();
    if (t && dict[t]) n.nodeValue = n.nodeValue.replace(t, dict[t]);
  }
}
