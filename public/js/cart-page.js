// Página do carrinho: linhas e totais confirmados pelo servidor (/api/cart/quote).
const { $, el, icon, kz, api, cart } = window.XC;
const root = $('[data-cart-page]');

let seq = 0;
async function render() {
  const lines = cart.lines();
  if (!lines.length) {
    root.replaceChildren(el('div', { class: 'empty' },
      el('p', { class: 'h-caps', text: 'O seu carrinho está vazio' }),
      el('p', { text: 'Descubra os quatro difusores da colecção Xcento.' }),
      el('a', { class: 'btn btn--primary', href: '/loja', text: 'Ver a colecção' })));
    return;
  }
  const my = ++seq;
  let q;
  try {
    q = await api('/api/cart/quote', { method: 'POST', body: { items: lines } });
  } catch (err) {
    if (my !== seq) return;
    root.replaceChildren(el('p', { class: 'note note--warn', text: err.message }));
    return;
  }
  if (my !== seq) return;
  // retira do carrinho local o que já não existe
  const known = new Set(q.lines.map((l) => l.slug));
  if (lines.some((l) => !known.has(l.slug))) { lines.filter((l) => !known.has(l.slug)).forEach((l) => cart.remove(l.slug)); }

  const rows = q.lines.map((l) => {
    const qtyInput = el('input', { type: 'number', inputmode: 'numeric', min: 1, max: 10, value: l.qty, 'aria-label': `Quantidade de ${l.name}` });
    qtyInput.addEventListener('change', () => cart.set(l.slug, Number(qtyInput.value) || 1));
    return el('li', { class: 'cline' },
      el('img', { src: `/assets/products/catalog/${l.image}-600.webp`, alt: '', width: 96, height: 120, loading: 'lazy' }),
      el('div', { class: 'cline__info' },
        el('a', { class: 'cline__name', href: `/produto/${l.slug}`, text: l.name }),
        el('p', { class: 'cline__meta', text: `${l.volumeMl ? `${l.volumeMl} ml · ` : ''}${kz(l.unitCents)} cada` }),
        l.available ? '' : el('p', { class: 'cline__warn', text: 'Quantidade acima do stock disponível.' }),
        el('div', { class: 'cline__row' },
          el('div', { class: 'qty qty--sm' },
            el('button', { class: 'qty__b', type: 'button', 'aria-label': 'Diminuir', onclick: () => l.qty > 1 && cart.set(l.slug, l.qty - 1) }, icon('minus')),
            qtyInput,
            el('button', { class: 'qty__b', type: 'button', 'aria-label': 'Aumentar', onclick: () => cart.set(l.slug, l.qty + 1) }, icon('plus'))),
          el('button', { class: 'cline__del', type: 'button', onclick: () => cart.remove(l.slug) }, icon('trash'), 'Retirar'))),
      el('p', { class: 'cline__total', text: kz(l.lineCents) }));
  });

  const blocked = q.problems.length > 0 && q.lines.some((l) => !l.available);
  root.replaceChildren(
    el('ul', { class: 'cart__lines' }, rows),
    el('aside', { class: 'sumbox', 'aria-label': 'Resumo' },
      q.problems.length ? el('div', { class: 'problems', role: 'alert' }, q.problems.map((p) => el('p', { text: p }))) : '',
      el('dl', {},
        el('div', {}, el('dt', { text: 'Subtotal' }), el('dd', { text: kz(q.subtotalCents) })),
        el('div', {}, el('dt', { text: 'Entrega' }), el('dd', { text: 'Confirmada depois da encomenda' })),
        el('div', { class: 'sum__total' }, el('dt', { text: 'Total' }), el('dd', { text: `${kz(q.subtotalCents)} + entrega` }))),
      blocked
        ? el('button', { class: 'btn btn--primary btn--block', type: 'button', disabled: true, text: 'Ajuste as quantidades' })
        : el('a', { class: 'btn btn--primary btn--block', href: '/checkout', text: 'Finalizar encomenda' }),
      el('a', { class: 'btn btn--ghost btn--block', href: '/loja', text: 'Continuar a explorar' })),
  );
}
cart.subscribe(render);
render();
