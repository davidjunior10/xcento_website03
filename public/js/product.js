// Página de produto: quantidade, adicionar ao carrinho, galeria e barra de compra fixa.
const { $, $$, cart, toast } = window.XC;

const buy = $('[data-buy]');
if (buy) {
  const input = $('input[name="qty"]', buy);
  const clampQty = (n) => Math.max(1, Math.min(10, Number.isFinite(n) ? Math.round(n) : 1));
  $('[data-qty-dec]', buy)?.addEventListener('click', () => { input.value = String(clampQty(Number(input.value) - 1)); });
  $('[data-qty-inc]', buy)?.addEventListener('click', () => { input.value = String(clampQty(Number(input.value) + 1)); });
  input.addEventListener('change', () => { input.value = String(clampQty(Number(input.value))); });
  buy.addEventListener('submit', (e) => {
    e.preventDefault();
    const qty = clampQty(Number(input.value));
    cart.add(buy.dataset.buy, qty);
    const name = $('.pdp__name')?.textContent?.trim() ?? 'Produto';
    toast(`${qty} × ${name} no carrinho.`, { href: '/checkout', label: 'Finalizar' });
  });

  // barra de compra: aparece quando o botão principal sai do ecrã
  const bar = $('[data-buybar]');
  const go = $('.buy__go', buy);
  if (bar && go && 'IntersectionObserver' in window) {
    bar.hidden = false;
    new IntersectionObserver(([en]) => {
      bar.classList.toggle('is-on', !en.isIntersecting && en.boundingClientRect.top < 0);
    }).observe(go);
  }
}

// galeria: miniaturas sincronizadas com o carrossel (scroll-snap nativo)
const gallery = $('[data-gallery]');
if (gallery) {
  const stageEl = $('.pdp__stage', gallery);
  const shots = $$('[data-shot]', gallery);
  const thumbs = $$('[data-thumb]', gallery);
  thumbs.forEach((t, i) => t.addEventListener('click', (e) => {
    e.preventDefault();
    stageEl.scrollTo({ left: shots[i].offsetLeft, behavior: window.XC.reduced.matches ? 'auto' : 'smooth' });
  }));
  let current = 0;
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (en.intersectionRatio < 0.6) continue;
      const i = shots.indexOf(en.target);
      if (i === current) continue;
      current = i;
      thumbs.forEach((t, j) => (j === i ? t.setAttribute('aria-current', 'true') : t.removeAttribute('aria-current')));
    }
  }, { root: stageEl, threshold: [0.6] });
  shots.forEach((s) => io.observe(s));
}
