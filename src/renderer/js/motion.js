// Pointer-driven effects. Passive animations are CSS only (see "motion" in styles.css).
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.body.matches('.calm,.gaming,.idle');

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
  if (tab.id !== 't-play' || still()) return;
  tab.classList.add('enter');
  timer = setTimeout(() => tab.classList.remove('enter'), 800);
}

export function mount() {
  const stage = document.querySelector('#landscape');
  const scene = document.querySelector('#t-play');
  scene.addEventListener('pointermove', e => {
    if (still() || document.body.matches('.scrolling,.details')) return;
    stage.style.setProperty('--pan', ((.5 - e.clientX / innerWidth) * 1.2) + 'vw ' +
      ((.5 - e.clientY / innerHeight) * 1.2) + 'vh');
  }, { passive: true });
  let settle;
  scene.addEventListener('scroll', () => {
    document.body.classList.add('scrolling');
    clearTimeout(settle);
    settle = setTimeout(() => document.body.classList.remove('scrolling'), 160);
    document.body.classList.toggle('details', scene.scrollTop > scene.clientHeight * .55);
  }, { passive: true });
  const play = document.querySelector('#play');
  play.addEventListener('click', () => burst(play));
  enter(document.querySelector('.tab.on'));
}
