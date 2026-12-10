// Página de favoritos: cartões construídos no cliente a partir da API pública de produtos.
const { $, el, icon, kz, fav, products, observeReveals } = window.XC;
const root = $('[data-fav-page]');

function card(p) {
  const promo = p.onPromo;
  return el('article', { class: 'card', 'data-product': p.slug },
    el('a', { class: 'card__media', href: `/produto/${p.slug}`, tabindex: -1, 'aria-hidden': 'true' },
      el('img', { src: `/assets/products/catalog/${p.image}-600.webp`, alt: '', width: 600, height: 750, loading: 'lazy' })),
    el('div', { class: 'card__body' },
      el('h3', { class: 'card__name' }, el('a', { href: `/produto/${p.slug}`, text: p.name })),
      el('p', { class: 'card__meta' }, el('span', { class: 'card__cat', text: p.categoryName }), p.volumeMl ? el('span', { class: 'card__vol', text: `${p.volumeMl} ml` }) : ''),
      el('p', { class: 'price' }, el('span', { class: 'price__now', text: kz(p.effectivePrice) }), promo ? el('s', { class: 'price__was', text: kz(p.price) }) : '')),
    el('div', { class: 'card__acts' },
      el('button', { class: 'fav', type: 'button', 'data-fav': p.slug, 'aria-pressed': 'true', 'aria-label': `Retirar ${p.name} dos favoritos` }, heart()),
      p.availability === 'esgotado' ? '' : el('button', { class: 'card__add', type: 'button', 'data-add': p.slug }, icon('bag'), el('span', {}, 'Adicionar', el('span', { class: 'sr', text: ` ${p.name} ao carrinho` })))));
}
function heart() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'i'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('width', '24'); svg.setAttribute('height', '24');
  svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', '1.5'); svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', 'M12 19.5s-7.25-4.4-7.25-9.6A4.15 4.15 0 0 1 12 7.4a4.15 4.15 0 0 1 7.25 2.5c0 5.2-7.25 9.6-7.25 9.6Z');
  svg.append(p);
  return svg;
}

let seq = 0;
async function render(list) {
  const my = ++seq;
  if (!list.length) {
    root.replaceChildren(el('div', { class: 'empty' },
      el('p', { class: 'h-caps', text: 'Ainda não guardou favoritos' }),
      el('p', { text: 'Toque no coração de um aroma para o guardar aqui.' }),
      el('a', { class: 'btn btn--primary', href: '/loja', text: 'Ver a colecção' })));
    return;
  }
  try {
    const items = await products(list);
    if (my !== seq) return;
    root.replaceChildren(...items.map(card));
  } catch (err) {
    root.replaceChildren(el('p', { class: 'note note--warn', text: err.message }));
  }
  observeReveals(root);
}
fav.subscribe(render);
render(fav.list());
