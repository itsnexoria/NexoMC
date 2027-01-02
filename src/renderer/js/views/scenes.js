import { $, h, icon, showModal, toast, errMsg } from '../ui.js';
import { S, hooks, cur, persist } from '../state.js';
import { openManager } from './sidebar.js';

const worlds = ['portal', 'sky', 'dusk', 'aurora'];
const key = p => 'nexo.scene.' + p.id;
const asset = name => 'assets/' + name + '.webp';
function source(p, i) {
  if (/^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(p.cover || '')) return p.cover;
  let saved;
  try { saved = localStorage.getItem(key(p)); } catch { /* Storage may be disabled. */ }
  return asset(worlds.includes(saved) ? saved : worlds[i % worlds.length]);
}

export function chooseScene(upload) {
  const p = cur();
  const close = showModal('Change banner', [
    h('div', { class: 'gallery' }, worlds.map(name =>
      h('button', { title: name, onclick: () => {
        try { localStorage.setItem(key(p), name); } catch (err) { toast(errMsg(err), 'err'); return; }
        p.cover = '';
        persist(); close(); hooks.play();
      } }, h('img', { src: asset(name), alt: name })))),
    h('button', { class: 'btn ghost', onclick: () => { close(); upload(); } }, icon('upload'), 'Upload')
  ]);
}

export function deck() {
  const strip = h('div', { id: 'strip' });
  const step = dir => strip.scrollBy({ left: dir * (strip.firstElementChild.offsetWidth + 14) });
  // Keep vertical wheel input native. Trackpads and Shift+wheel scroll horizontally.
  return h('div', { class: 'deck' },
    h('div', { class: 'deck-head' },
      h('button', { onclick: openManager }, 'Profiles', h('span', { id: 'profile-count' }), icon('chevron-right', 16)),
      h('button', { class: 'icon-btn', title: 'New profile', onclick: () => $('#addp').click() }, icon('plus')),
      h('button', { class: 'icon-btn prev', title: 'Previous', onclick: () => step(-1) }, icon('chevron-left')),
      h('button', { class: 'icon-btn next', title: 'Next', onclick: () => step(1) }, icon('chevron-right'))),
    strip);
}

let current, previous, revision = 0;
export function syncScene() {
  const strip = $('#strip');
  const p = cur();
  const changed = current !== p.id;
  current = p.id;
  const images = S.profiles.map(source);
  const src = images[S.profiles.indexOf(p)];
  if (src !== previous) {
    previous = src;
    const request = ++revision;
    const layer = h('img', { alt: '', src });
    const stage = $('#landscape');
    layer.decode().then(() => {
      if (request !== revision) return;
      stage.append(layer);
      while (stage.children.length > 2) stage.firstChild.remove();
      setTimeout(() => { if (layer === stage.lastChild) layer.previousElementSibling?.remove(); }, 850);
    }).catch(() => { if (request === revision) previous = null; });
  }
  if (changed && !document.body.matches('.calm,.idle,.gaming') && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    $('.hero-body').animate([{opacity:0, transform:'translateY(14px)'},{opacity:1,transform:'none'}],
      {duration:470,easing:'cubic-bezier(.2,.75,.2,1)'});
  }
  $('#profile-count').textContent = S.profiles.length;
  const focused = strip.contains(document.activeElement);
  strip.replaceChildren(...S.profiles.map((q, i) => {
    const tile = h('button', { class:'world', 'aria-pressed':String(q === p), title:q.name,
      onclick: () => { if (q !== cur()) { S.cur = q.id; hooks.all(); } } },
      h('img', {src:images[i], loading:'lazy', alt:''}),
      h('b', {}), h('small', {}, q.loader + '  ·  ' + q.mc),
      q === p ? icon('check', 14) : null);
    $('b',tile).textContent = q.name;
    return tile;
  }), h('button', {class:'world create', onclick: () => $('#addp').click()}, icon('plus'), 'New profile'));
  const reveal = () => {
    const active = $('.world[aria-pressed=true]');
    if (!active) return;
    if (focused) active.focus({preventScroll:true});
    const a = active.getBoundingClientRect(), b = strip.getBoundingClientRect();
    if (a.right > b.right || a.left < b.left) strip.scrollBy({left:a.left - b.left});
  };
  if (changed || focused) requestAnimationFrame(reveal);
  const controls = () => {
    $('.prev').disabled = strip.scrollLeft < 2;
    $('.next').disabled = strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 2;
  };
  strip.onscroll = controls;
  if (!strip.dataset.bound) {
    new ResizeObserver(controls).observe(strip);
    strip.dataset.bound = '1';
  }
  requestAnimationFrame(controls);
}
