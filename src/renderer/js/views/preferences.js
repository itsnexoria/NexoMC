import { h, icon } from '../ui.js';

// Keep each panel mounted so edits and results survive section changes.
export function preferences(root, onSelect) {
  const panels = Array.from(root.children);
  const menu = h('nav', { class: 'pref-menu', 'aria-label': document.querySelector('[data-t=' + root.id.slice(2) + ']').textContent });
  const body = h('div', { class: 'pref-body' }, panels);
  const select = (key, clicked) => {
    root.dataset.section = key;
    panels.forEach(panel => { panel.hidden = panel.id !== key; });
    for (const button of menu.children) button.setAttribute('aria-current', String(button.getAttribute('aria-controls') === key));
    if (clicked) body.scrollTop = 0;
    if (root.classList.contains('on')) onSelect?.(key);
  };
  panels.forEach((panel, i) => {
    panel.id ||= root.id + '-group-' + i;
    const title = panel.querySelector('h3');
    const glyph = title?.querySelector('.ico')?.cloneNode(true) || icon('folder');
    const button = h('button', { 'aria-controls': panel.id, onclick: () => select(panel.id, true) },
      glyph, h('span', {}, title?.textContent || 'Profiles'), icon('chevron-right', 14));
    menu.append(button);
  });
  root.replaceChildren(menu, body);
  select(root.dataset.section || panels[0].id);
}
