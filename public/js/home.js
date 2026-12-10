// Homepage: o momento interactivo ("prima e mantenha para acender a colecção") e o parallax editorial.
const { reduced, lite, touch } = window.XC;

// ---------- ritual ----------
const ritual = document.querySelector('[data-ritual]');
if (ritual) {
  const btn = ritual.querySelector('[data-hold]');
  const mist = ritual.querySelector('[data-mist]');
  const help = ritual.querySelector('[data-hold-help]');
  const items = [...ritual.querySelectorAll('[data-ritual-item]')];
  const HOLD_MS = 1600;
  let h = 0, holding = false, done = false, raf = null, last = 0, lastH = -1, lit = 0;

  const write = () => {
    const r = Math.round(h * 200) / 200;
    if (r === lastH) return;
    lastH = r;
    btn.style.setProperty('--h', String(r));
    mist.style.setProperty('--m', String(r));
    // acende os frascos em sequência, à medida que a pressão se mantém
    const n = done ? items.length : Math.floor(h * items.length + 0.0001);
    if (n !== lit) { lit = n; items.forEach((it, i) => it.classList.toggle('lit', i < n)); }
  };
  const step = (now) => {
    const dt = Math.min(64, now - (last || now)); last = now;
    if (holding) h = Math.min(1, h + dt / HOLD_MS);
    else h = Math.max(0, h - (dt / HOLD_MS) * 1.4 * Math.max(.25, h)); // largar cedo: desce com suavidade, sem saltar para zero
    if (h >= 1 && !done) complete();
    write();
    if ((holding && h < 1) || (!holding && h > 0 && !done)) raf = requestAnimationFrame(step);
    else { raf = null; last = 0; }
  };
  const start = (e) => {
    if (done) return;
    if (e.type === 'keydown' && !(e.key === ' ' || e.key === 'Enter')) return;
    if (e.type === 'keydown' && e.repeat) return;
    e.preventDefault();
    holding = true; btn.classList.add('is-holding');
    if (raf === null) raf = requestAnimationFrame(step);
  };
  const stop = (e) => {
    if (e?.type === 'keyup' && !(e.key === ' ' || e.key === 'Enter')) return;
    holding = false; btn.classList.remove('is-holding');
    if (raf === null && !done) raf = requestAnimationFrame(step);
  };
  function complete() {
    done = true; h = 1; holding = false;
    ritual.classList.add('is-done');
    btn.classList.remove('is-holding');
    btn.setAttribute('aria-pressed', 'true');
    help.textContent = 'A colecção está acesa. Escolha o seu aroma.';
    items.forEach((it) => it.classList.add('lit'));
  }
  // movimento reduzido: estado final imediato, sem pressão
  const pin = () => { if (reduced.matches) { complete(); write(); } };
  reduced.addEventListener('change', pin);
  pin();

  btn.addEventListener('pointerdown', (e) => { btn.setPointerCapture?.(e.pointerId); start(e); });
  btn.addEventListener('pointerup', stop);
  btn.addEventListener('pointercancel', stop);
  btn.addEventListener('lostpointercapture', stop);
  btn.addEventListener('keydown', start);
  btn.addEventListener('keyup', stop);
  btn.addEventListener('blur', () => stop());
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
}

// ---------- parallax editorial (só transform; repousa fora do ecrã) ----------
// Em ecrãs tácteis e dispositivos modestos o parallax fica desligado: o scroll por inércia
// tornaria o movimento irregular e não acrescenta nada à leitura.
const par = document.querySelector('[data-parallax]');
if (par && !lite && !touch.matches) {
  const fig = par.parentElement;
  let on = false, raf = null, lastY = null;
  const frame = () => {
    raf = null;
    if (!on || reduced.matches) return;
    const r = fig.getBoundingClientRect();
    const p = (r.top + r.height / 2 - innerHeight / 2) / (innerHeight + r.height); // -0.5..0.5
    const y = Math.round(p * -0.14 * r.height);
    if (y !== lastY) { lastY = y; par.style.setProperty('--py', `${y}px`); }
  };
  const req = () => { if (raf === null) raf = requestAnimationFrame(frame); };
  new IntersectionObserver((en) => { on = en[0].isIntersecting; if (on) req(); }).observe(fig);
  addEventListener('scroll', req, { passive: true });
  reduced.addEventListener('change', () => { if (reduced.matches) { par.style.removeProperty('--py'); lastY = null; } else req(); });
}
