import { $, h, icon } from '../ui.js';

const url = n => /^\d/.test(n.version || '') && n.type === 'release'
  ? `https://www.minecraft.net/en-us/article/minecraft-java-edition-${n.version.replace(/\./g, '-')}`
  : `https://www.minecraft.net/en-us/search?q=${encodeURIComponent(n.title)}`;

export function mount(root) {
  root.append(h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h3', {}, icon('newspaper'), 'Minecraft news')), h('div', { class: 'news', id: 'news' }, h('div', { class: 'empty' }, 'Loading...'))));
  function load() {
    if (document.body.matches('.idle')) {
      addEventListener('nexo-resume', load, { once: true });
      return;
    }
    nexo.news().then(list => {
    const box = $('#news'); box.replaceChildren();
    if (!list.length) return box.append(h('div', { class: 'empty' }, 'News unavailable offline'));
    for (const n of list)
      box.append(h('div', { class: 'ncard', onclick: () => nexo.openExternal(url(n)) },
        n.image ? h('img', { loading: 'lazy', decoding: 'async', src: n.image, alt: '' }) : h('div', { class: 'ph', style: 'height:120px;width:100%' }),
        h('div', { class: 'nbody' }, h('span', { class: 'pill' }, n.type || 'news'), h('b', {}, n.title), h('small', {}, n.text))));
  }).catch(() => { $('#news').replaceChildren(h('div', { class: 'empty' }, 'News unavailable offline')); });
  }
  setTimeout(load, 1200);
}
