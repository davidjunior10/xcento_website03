// Hero com scrub do vídeo por scroll (padrão 10k-websites: references/scrub-pipeline.md).
// Vídeos: hero-scrub.mp4 (720×1280, GOP 8) para desktop; hero-scrub-m.mp4 (540×960, GOP 4, 3,3 MB)
// para ecrãs tácteis e estreitos, onde procuras mais curtas tornam o scrub fluido. Ambos sem áudio.

const hero = document.querySelector('[data-hero]');
if (hero) init();

function init() {
  const stage = hero.querySelector('[data-stage]');
  const video = hero.querySelector('[data-video]');
  const posterLayer = hero.querySelector('[data-poster]');
  const ring = hero.querySelector('[data-ring]');
  const rail = hero.querySelector('[data-rail]');
  const railBox = rail?.parentElement;
  const cue = hero.querySelector('[data-cue]');
  const small = matchMedia('(max-width: 900px), (pointer: coarse)').matches;
  const VIDEO_URL = small ? '/assets/videos/hero-scrub-m.mp4' : '/assets/videos/hero-scrub.mp4';
  const POSTER_URL = '/assets/videos/hero-poster.webp';
  const VIDEO_BYTES = small ? 3300451 : 5470497; // tamanho real: usado se faltar Content-Length

  // Condição do hero estático. Tem de coincidir EXACTAMENTE com o CSS e src/views/home.ts.
  // A poupança de dados é tratada à parte (fica o poster, com as legendas a seguir o scroll).
  const GATES = ['(prefers-reduced-motion: reduce)'];

  // ---------- bandas de legenda ----------
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const smoothstep = (p, e0, e1) => { const t = clamp((p - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
  function rng(seed) { let s = seed >>> 0; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }

  const bandEls = [...hero.querySelectorAll('[data-band]')];
  const bands = bandEls.map((node, i) => {
    const a = Number(node.dataset.a), b = Number(node.dataset.b);
    const fx = node.dataset.fx;
    const words = [...node.querySelectorAll('.w')];
    const rand = rng(1009 + i * 97);
    // limiares por palavra, decididos uma vez (semente fixa: iguais em cada visita)
    words.forEach((w, j) => {
      const th = words.length > 1 ? (j / (words.length - 1)) * 0.5 : 0;
      w.style.setProperty('--th', (th + rand() * 0.04).toFixed(3));
      if (fx === 'weave') w.style.setProperty('--jy', `${(j % 2 ? 1 : -1) * (22 + rand() * 12)}px`);
    });
    return { node, a, b, first: i === 0, last: i === bandEls.length - 1, ramp: node.dataset.ramp ? Number(node.dataset.ramp) : 0, op: -1, k: -1 };
  });

  // primeira banda: rampa de montagem no carregamento, que passa depois para o scroll
  const loadStart = performance.now();
  function loadRamp(now) {
    const t = clamp((now - loadStart) / 1400, 0, 1);
    loadK = 1 - Math.pow(1 - t, 3);
    updateCaptions(shown);
    if (t < 1) requestAnimationFrame(loadRamp);
  }

  function updateCaptions(p) {
    for (const band of bands) {
      const { a, b } = band;
      const f = Math.min(0.02, (b - a) / 3);
      const inOp = band.first ? 1 : smoothstep(p, a, a + f);
      const outOp = band.last ? 1 : 1 - smoothstep(p, b - f, b);
      let op = inOp * outOp;
      let k = clamp((p - a) / (band.ramp || Math.min(0.025, (b - a) * 0.35)), 0, 1);
      if (band.first) k = Math.max(k, loadK);
      op = Math.round(op * 1000) / 1000;
      if (op !== band.op) { band.op = op; band.node.style.opacity = String(op); band.node.style.visibility = op === 0 ? 'hidden' : 'visible'; }
      if (Math.abs(k - band.k) > 0.008 || (k === 1 && band.k !== 1) || (k === 0 && band.k !== 0)) { band.k = k; band.node.style.setProperty('--k', k.toFixed(3)); }
    }
    railWrite(p);
  }
  let lastRail = -1, cueGone = null;
  function railWrite(p) {
    const r = Math.round(p * 200) / 200;
    if (r !== lastRail && railBox) { lastRail = r; railBox.style.setProperty('--p', String(r)); }
    const g = p > 0.03;
    if (g !== cueGone && cue) { cueGone = g; cue.classList.toggle('is-gone', g); }
  }

  // ---------- progresso do hero ----------
  function heroProgress() {
    const rect = hero.getBoundingClientRect();
    const range = hero.offsetHeight - innerHeight;
    return range > 0 ? clamp(-rect.top / range, 0, 1) : 0;
  }

  // ---------- seeks controlados ----------
  let seekBusy = false;
  let pendingTime = null;
  function requestSeek(t) {
    if (!video.duration || !videoReady) return;
    if (seekBusy) { pendingTime = t; return; }
    if (Math.abs(video.currentTime - t) < 0.001) return;
    seekBusy = true;
    video.currentTime = t;
  }
  video.addEventListener('seeked', () => {
    seekBusy = false;
    if (pendingTime !== null) { const t = pendingTime; pendingTime = null; requestSeek(t); }
  });
  video.addEventListener('error', () => { seekBusy = false; pendingTime = null; failVideo(); });

  // ---------- lerp num ciclo rAF que repousa ----------
  let target = 0, shown = 0, rafId = null, lastTick = 0, heroOnScreen = true, videoReady = false;
  let loadK = 0;
  function tick(now) {
    const dt = Math.min(100, now - (lastTick || now));
    lastTick = now;
    const k = 0.16;
    shown += (target - shown) * (1 - Math.pow(1 - k, dt / 16.667));
    if (Math.abs(target - shown) < 0.0005) { shown = target; rafId = null; lastTick = 0; }
    else rafId = requestAnimationFrame(tick);
    requestSeek(shown * (video.duration || 0));
    updateCaptions(shown);
  }
  function onScroll() {
    target = heroProgress();
    if (rafId === null && heroOnScreen) rafId = requestAnimationFrame(tick);
  }
  new IntersectionObserver((entries) => {
    heroOnScreen = entries[0].isIntersecting;
    if (heroOnScreen && scrubOn) onScroll();
  }).observe(hero);

  // ---------- carregamento do vídeo (Blob em streaming, com anel e vigilante) ----------
  let initDone = false;
  function initHeroOnce() {
    if (initDone) return;
    initDone = true;
    posterLayer.style.backgroundImage = `url('${POSTER_URL}')`;
    // Poupança de dados activa: não descarrega os 5 MB do vídeo; o poster e as legendas continuam.
    if (navigator.connection?.saveData) { failVideo(); return; }
    let started = false;
    const startBlobFetch = () => { if (started) return; started = true; loadHeroBlob().catch(failVideo); };
    const posterImg = new Image();
    posterImg.onload = startBlobFetch;
    posterImg.onerror = startBlobFetch;
    posterImg.src = POSTER_URL;
    setTimeout(startBlobFetch, 4000);
  }
  async function loadHeroBlob() {
    const ctrl = new AbortController();
    let watchdog = setTimeout(() => ctrl.abort(), 20000);
    const res = await fetch(VIDEO_URL, { priority: 'low', signal: ctrl.signal });
    if (!res.ok || !res.body) throw new Error('vídeo indisponível');
    const total = Number(res.headers.get('Content-Length')) || VIDEO_BYTES;
    const reader = res.body.getReader();
    const chunks = [];
    let got = 0, lastRing = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      clearTimeout(watchdog);
      watchdog = setTimeout(() => ctrl.abort(), 20000);
      chunks.push(value);
      got += value.length;
      const frac = Math.min(1, got / total);
      const now = performance.now();
      if (now - lastRing > 100 || frac === 1) { lastRing = now; ring?.style.setProperty('--ld', String(Math.round(126 * (1 - frac)))); }
    }
    clearTimeout(watchdog);
    ring?.style.setProperty('--ld', '0');
    video.src = URL.createObjectURL(new Blob(chunks, { type: 'video/mp4' }));
    video.load();
    video.addEventListener('canplay', () => {
      videoReady = true;
      // Safari em iOS só pinta fotogramas procurados depois de o vídeo ter tocado uma vez (está sem som).
      video.play()?.then(() => { video.pause(); requestSeek(shown * video.duration); }).catch(() => {});
      requestSeek(heroProgress() * video.duration);
      stage.classList.add('video-ready');
    }, { once: true });
  }
  function failVideo() {
    stage.classList.add('video-failed');  // o poster e as legendas continuam: a página fica completa
    ring?.remove();
  }

  // ---------- condição do hero estático, viva ----------
  let scrubOn = false;
  function enableScrub() {
    if (scrubOn) return; scrubOn = true;
    initHeroOnce();
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', onScroll, { passive: true });
    bands.forEach((b) => { b.op = -1; b.k = -1; });
    target = shown = heroProgress();
    if (loadK === 0) requestAnimationFrame(loadRamp);
    updateCaptions(shown);
    onScroll();
  }
  function disableScrub() {
    if (!scrubOn) return; scrubOn = false;
    removeEventListener('scroll', onScroll);
    removeEventListener('resize', onScroll);
    if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; lastTick = 0; }
    pinToFinalStates();
  }
  // estático: o CSS mostra tudo no estado final; retiramos os estilos escritos pelo scrub
  function pinToFinalStates() {
    for (const b of bands) { b.node.style.removeProperty('opacity'); b.node.style.removeProperty('visibility'); b.node.style.setProperty('--k', '1'); b.op = -1; b.k = -1; }
  }
  function applyHeroMode() {
    if (MQLS.some((m) => m.matches)) disableScrub(); else enableScrub();
  }
  const MQLS = GATES.map((q) => matchMedia(q));
  MQLS.forEach((m) => m.addEventListener('change', applyHeroMode));
  applyHeroMode();
  if (!scrubOn) pinToFinalStates();
}
