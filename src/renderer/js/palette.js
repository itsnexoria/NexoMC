import { h } from './ui.js';

// Ctrl+K command palette. `actions`: [{ label, hint, run }]
export function openPalette(actions) {
  if (document.querySelector('.palette')) return;
  let sel = 0, shown = actions;
  const input = h('input', { class: 'input', placeholder: 'Type a command, tab or profile...' });
  const list = h('div', { class: 'pal-list' });
  const close = () => ov.remove();
  const run = a => { close(); a && a.run(); };
  const draw = () => {
    list.replaceChildren(...shown.slice(0, 9).map((a, i) =>
      h('div', { class: 'pal-item' + (i === sel ? ' on' : ''), onclick: () => run(a), onmousemove: () => { if (sel !== i) { sel = i; draw(); } } },
        h('span', {}, a.label), h('small', {}, a.hint || ''))));
    if (!shown.length) list.append(h('div', { class: 'empty' }, 'No matches'));
  };
  input.oninput = () => {
    const q = input.value.toLowerCase().trim();
    shown = actions.filter(a => a.label.toLowerCase().includes(q)); sel = 0; draw();
  };
  input.onkeydown = e => {
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, Math.min(shown.length, 9) - 1); draw(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); draw(); e.preventDefault(); }
    else if (e.key === 'Enter') run(shown[sel]);
  };
  const ov = h('div', { class: 'overlay palette', onclick: e => e.target === ov && close() },
    h('div', { class: 'modal pal' }, input, list));
  document.body.append(ov); draw(); input.focus();
}
