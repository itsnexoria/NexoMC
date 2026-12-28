// Pointer-driven effects. Passive animations are CSS only (see "motion" in styles.css).
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.body.matches('.calm,.gaming,.idle');

// The island leans away from the pointer.
function parallax(hero) {
  const art = hero.querySelector('.hero-emblem');
  hero.addEventListener('pointermove', e => {
    if (still()) return;
    const r = hero.getBoundingClientRect();
    art.style.translate = `${(0.5 - (e.clientX - r.left) / r.width) * 22}px ${(0.5 - (e.clientY - r.top) / r.height) * 14}px`;
  });
  hero.addEventListener('pointerleave', () => { art.style.translate = ''; });
}

// Block debris from the PLAY button.
function burst(btn) {
  if (still()) return;
  const r = btn.getBoundingClientRect();
  for (let i = 0; i < 22; i++) {
    const bit = document.createElement('i');
    bit.className = 'bit';
    bit.style.left = r.left + Math.random() * r.width + 'px';
    bit.style.top = r.top + r.height / 2 + 'px';
    if (i % 3 === 0) bit.style.background = 'var(--acc2)';
    document.body.append(bit);
    const dx = (Math.random() - 0.5) * 220, up = 50 + Math.random() * 110, turn = Math.random() * 360;
    bit.animate([
      { transform: 'none', opacity: 1 },
      { transform: `translate(${dx * 0.6}px,${-up}px) rotate(${turn}deg)`, opacity: 1, offset: 0.4 },
      { transform: `translate(${dx}px,${up}px) rotate(${turn * 2}deg)`, opacity: 0 }
    ], { duration: 700 + Math.random() * 300, easing: 'cubic-bezier(.3,.5,.6,1)' }).onfinish = () => bit.remove();
  }
}

let timer;
// Staggered entrance, only on tab change so re-renders don't replay it.
export function enter(tab) {
  clearTimeout(timer);
  document.querySelectorAll('.tab.enter').forEach(t => t.classList.remove('enter'));
  tab.classList.add('enter');
  timer = setTimeout(() => tab.classList.remove('enter'), 800);
}

export function mount() {
  parallax(document.querySelector('.hero'));
  const play = document.querySelector('#play');
  play.addEventListener('click', () => burst(play));
  enter(document.querySelector('.tab.on'));
}
