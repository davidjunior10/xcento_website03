// Catálogo e página de produto.
import { config } from '../config.ts';
import type { Ctx } from '../http.ts';
import type { Product, SortKey } from '../db/catalog.ts';
import { html, raw, kz, type SafeHtml } from './html.ts';
import { icon, diamond } from './icons.ts';
import { layout } from './layout.ts';

export function priceBlock(p: Product): SafeHtml {
  return p.on_promo
    ? html`<p class="price"><span class="sr">Preço promocional:</span><span class="price__now">${kz(p.effective_price_cents)}</span> <s class="price__was"><span class="sr">Preço anterior:</span>${kz(p.price_cents)}</s></p>`
    : html`<p class="price"><span class="price__now">${kz(p.effective_price_cents)}</span></p>`;
}

export function productCard(p: Product, opts: { eager?: boolean; sizes?: string } = {}): SafeHtml {
  const sizes = opts.sizes ?? '(max-width: 720px) 50vw, (max-width: 1100px) 33vw, 25vw';
  return html`
<article class="card" data-reveal data-product="${p.slug}">
  <a class="card__media" href="/produto/${p.slug}" tabindex="-1" aria-hidden="true">
    <img src="/assets/products/catalog/${p.image}-600.webp"
      srcset="/assets/products/catalog/${p.image}-600.webp 600w, /assets/products/catalog/${p.image}.webp 1200w"
      sizes="${sizes}" width="600" height="750" alt="" ${opts.eager ? raw('fetchpriority="high"') : raw('loading="lazy" decoding="async"')}>
  </a>
  <div class="card__body">
    <h3 class="card__name"><a href="/produto/${p.slug}">${p.name}</a></h3>
    <p class="card__meta"><span class="card__cat">${p.category_name}</span>${p.volume_ml ? html`<span class="card__vol">${p.volume_ml} ml</span>` : ''}</p>
    ${priceBlock(p)}
    ${p.availability === 'esgotado' ? html`<p class="stock stock--out">Esgotado</p>` : ''}
  </div>
  <div class="card__acts">
    <button class="fav" type="button" data-fav="${p.slug}" aria-pressed="false" aria-label="Guardar ${p.name} nos favoritos">${icon('heart')}</button>
    <button class="card__add" type="button" data-add="${p.slug}" ${p.availability === 'esgotado' ? raw('disabled') : ''}>
      ${icon('bag')}<span>Adicionar<span class="sr"> ${p.name} ao carrinho</span></span>
    </button>
  </div>
</article>`;
}

const SORT_LABEL: Record<SortKey, string> = {
  relevancia: 'Em destaque', 'preco-asc': 'Preço: do mais baixo', 'preco-desc': 'Preço: do mais alto', nome: 'Nome (A–Z)', volume: 'Formato: do maior',
};

export function catalogPage(ctx: Ctx, d: {
  items: Product[]; total: number; page: number; pages: number; q: string; category: string; sort: SortKey;
  categories: { slug: string; name: string; count: number }[];
}): string {
  const qs = (over: Record<string, string | number>) => {
    const p = new URLSearchParams();
    const merged: Record<string, string | number> = { q: d.q, categoria: d.category, ordem: d.sort === 'relevancia' ? '' : d.sort, pagina: '', ...over };
    for (const [k, v] of Object.entries(merged)) {
      if (v === '' || (k === 'pagina' && Number(v) === 1)) continue; // a página 1 não leva parâmetro
      p.set(k, String(v));
    }
    const s = p.toString();
    return '/loja' + (s ? `?${s}` : '');
  };
  const catName = d.categories.find((c) => c.slug === d.category)?.name;
  const heading = d.q ? `Resultados para “${d.q}”` : catName ?? 'A colecção';
  const body = html`
<section class="shop">
  <header class="shop__head">
    <nav class="crumbs" aria-label="Localização"><ol><li><a href="/">Início</a></li><li aria-current="page">Loja</li></ol></nav>
    <h1 class="h-display">${heading}</h1>
    <p class="shop__lede">${d.total === 1 ? '1 produto' : `${d.total} produtos`}${d.q ? '' : '. Difusores em varetas para perfumar a casa todos os dias.'}</p>
  </header>

  <form class="shop__bar" method="get" action="/loja" data-autosubmit>
    <fieldset class="chips">
      <legend class="sr">Categoria</legend>
      <a class="chip" href="${qs({ categoria: '', pagina: '' })}" ${!d.category ? raw('aria-current="true"') : ''}>${diamond()}Todos</a>
      ${d.categories.map((c) => html`<a class="chip" href="${qs({ categoria: c.slug, pagina: '' })}" ${d.category === c.slug ? raw('aria-current="true"') : ''}>${diamond()}${c.name} <span class="chip__n">${c.count}</span></a>`)}
    </fieldset>
    <div class="shop__tools">
      ${d.q ? html`<input type="hidden" name="q" value="${d.q}">` : ''}
      ${d.category ? html`<input type="hidden" name="categoria" value="${d.category}">` : ''}
      <label class="select">
        <span>Ordenar</span>
        <select name="ordem">
          ${(Object.keys(SORT_LABEL) as SortKey[]).map((k) => html`<option value="${k === 'relevancia' ? '' : k}" ${d.sort === k ? raw('selected') : ''}>${SORT_LABEL[k]}</option>`)}
        </select>
      </label>
      <noscript><button class="btn btn--ghost" type="submit">Aplicar</button></noscript>
    </div>
  </form>

  ${d.items.length
    ? html`<div class="grid">${d.items.map((p, i) => productCard(p, { eager: i < 2 }))}</div>`
    : html`<div class="empty"><p class="h-caps">Nenhum aroma encontrado</p><p>Experimente outra palavra ou veja toda a colecção.</p><a class="btn" href="/loja">Ver toda a colecção</a></div>`}

  ${d.pages > 1 ? html`<nav class="pager" aria-label="Páginas">
    ${d.page > 1 ? html`<a class="btn btn--ghost" href="${qs({ pagina: d.page - 1 })}" rel="prev">Anterior</a>` : ''}
    <span>Página ${d.page} de ${d.pages}</span>
    ${d.page < d.pages ? html`<a class="btn btn--ghost" href="${qs({ pagina: d.page + 1 })}" rel="next">Seguinte</a>` : ''}
  </nav>` : ''}
</section>`;

  return layout(ctx, {
    title: d.q ? `Pesquisa: ${d.q}` : catName ?? 'Loja',
    description: 'Difusores em varetas Xcento Aromas: Black Bonsoir, Red Hipnoz, Black Orkid e Cristal Love. Encomende online em Angola.',
    path: d.category ? `/loja?categoria=${d.category}` : '/loja',
    noindex: Boolean(d.q) || d.page > 1 || d.sort !== 'relevancia',
    bodyClass: 'counter',
    jsonLd: [{
      '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Início', item: config.publicBaseUrl + '/' },
        { '@type': 'ListItem', position: 2, name: 'Loja', item: config.publicBaseUrl + '/loja' },
      ],
    }],
  }, body);
}

function galleryImages(p: Product): { src: string; srcset?: string; alt: string; cls: string }[] {
  const imgs = [
    { src: `/assets/products/catalog/${p.image}.webp`, srcset: `/assets/products/catalog/${p.image}-600.webp 600w, /assets/products/catalog/${p.image}.webp 1200w`, alt: `${p.name}, difusor em varetas${p.volume_ml ? ` de ${p.volume_ml} ml` : ''}, vista de frente`, cls: 'g--pearl' },
    { src: `/assets/products/transparent/${p.image}.webp`, alt: `${p.name} sobre fundo vinho`, cls: 'g--wine' },
  ];
  for (const g of p.gallery) {
    if (g.startsWith('video:')) {
      const name = g.slice(6).replace(/[^a-z-]/g, '');
      imgs.push({ src: `/assets/videos/${name}.webp`, alt: `${p.name} entre orquídeas e luz dourada`, cls: 'g--film' });
    }
  }
  return imgs;
}

export function productPage(ctx: Ctx, p: Product, related: Product[]): string {
  const imgs = galleryImages(p);
  const url = `${config.publicBaseUrl}/produto/${p.slug}`;
  const body = html`
<article class="pdp" data-pdp="${p.slug}">
  <nav class="crumbs pdp__crumbs" aria-label="Localização"><ol><li><a href="/">Início</a></li><li><a href="/loja">Loja</a></li><li><a href="/loja?categoria=${p.category_slug}">${p.category_name}</a></li><li aria-current="page">${p.name}</li></ol></nav>

  <div class="pdp__gallery" data-gallery>
    <div class="pdp__stage">
      ${imgs.map((g, i) => html`<figure class="pdp__shot ${g.cls}" id="foto-${i + 1}" data-shot>
        <img src="${g.src}" ${g.srcset ? html`srcset="${g.srcset}" sizes="(max-width: 900px) 100vw, 55vw"` : ''} alt="${g.alt}" width="1200" height="1500" ${i === 0 ? raw('fetchpriority="high"') : raw('loading="lazy" decoding="async"')}>
      </figure>`)}
    </div>
    <div class="pdp__thumbs" role="group" aria-label="Fotografias">
      ${imgs.map((g, i) => html`<a href="#foto-${i + 1}" class="pdp__thumb ${g.cls}" data-thumb="${i}" ${i === 0 ? raw('aria-current="true"') : ''}><img src="${g.src}" alt="" width="96" height="120" loading="lazy"><span class="sr">Fotografia ${i + 1}</span></a>`)}
    </div>
  </div>

  <div class="pdp__info">
    <h1 class="h-display pdp__name">${p.name}</h1>
    <p class="pdp__short">${p.short_description}</p>
    ${priceBlock(p)}
    <p class="stock ${p.availability === 'esgotado' ? 'stock--out' : 'stock--in'}">${diamond()}${p.availability === 'esgotado'
      ? 'Esgotado de momento'
      : p.stock !== null ? `Disponível: ${p.stock} em stock` : 'Disponível para encomenda. A equipa confirma a disponibilidade antes do pagamento.'}</p>

    <dl class="spec">
      ${p.volume_ml ? html`<div><dt>Formato</dt><dd>${p.volume_ml} ml</dd></div>` : ''}
      <div><dt>Tipo</dt><dd>Difusor em varetas</dd></div>
    </dl>

    <form class="buy" data-buy="${p.slug}">
      <div class="qty" data-qty>
        <label class="sr" for="qty-${p.slug}">Quantidade</label>
        <button type="button" class="qty__b" data-qty-dec aria-label="Diminuir quantidade">${icon('minus')}</button>
        <input id="qty-${p.slug}" name="qty" type="number" inputmode="numeric" min="1" max="10" value="1">
        <button type="button" class="qty__b" data-qty-inc aria-label="Aumentar quantidade">${icon('plus')}</button>
      </div>
      <button class="btn btn--primary buy__go" type="submit" ${p.availability === 'esgotado' ? raw('disabled') : ''}>${icon('bag')}<span>Adicionar ao carrinho</span></button>
      <button class="fav fav--lg" type="button" data-fav="${p.slug}" aria-pressed="false" aria-label="Guardar ${p.name} nos favoritos">${icon('heart')}</button>
    </form>

    <div class="pdp__desc">
      <h2 class="h-caps">Descrição</h2>
      <p>${p.description}</p>
      ${p.olfactory_notes ? html`<h2 class="h-caps">Notas olfactivas</h2><p>${p.olfactory_notes}</p>` : ''}
    </div>

    <ul class="assure">
      <li>${icon('truck')}<div><strong>Entrega</strong><span>Custo e prazo confirmados pela equipa Xcento depois da encomenda. <a href="/entregas">Saber mais</a></span></div></li>
      <li>${icon('bank')}<div><strong>Pagamento</strong><span>Por transferência bancária, só depois de a equipa confirmar a encomenda.</span></div></li>
      <li>${icon('chat')}<div><strong>Dúvidas</strong><span>Fale connosco pelo <a href="https://wa.me/${config.contact.whatsapp}" rel="noopener" target="_blank">WhatsApp</a>.</span></div></li>
    </ul>
  </div>
</article>

${related.length ? html`<section class="related" aria-labelledby="rel-h">
  <h2 id="rel-h" class="h-display h-display--sm">Para outras divisões</h2>
  <div class="grid grid--3">${related.map((r) => productCard(r))}</div>
</section>` : ''}

<div class="buybar" data-buybar hidden>
  <div class="buybar__in">
    <img src="/assets/products/catalog/${p.image}-600.webp" width="48" height="60" alt="">
    <div><p class="buybar__name">${p.name}</p><p class="buybar__price">${kz(p.effective_price_cents)}</p></div>
    <button class="btn btn--primary" type="button" data-add="${p.slug}" ${p.availability === 'esgotado' ? raw('disabled') : ''}>Adicionar</button>
  </div>
</div>`;

  return layout(ctx, {
    title: `${p.name}${p.volume_ml ? ` ${p.volume_ml} ml` : ''}`,
    description: `${p.short_description} ${kz(p.effective_price_cents)}. Encomende online na Xcento Aromas.`,
    path: `/produto/${p.slug}`,
    image: `/assets/products/catalog/${p.image}.webp`,
    type: 'product',
    bodyClass: 'counter',
    scripts: ['product'],
    jsonLd: [{
      '@context': 'https://schema.org', '@type': 'Product', name: p.name, description: p.description, sku: p.slug,
      category: p.category_name, brand: { '@type': 'Brand', name: 'Xcento Aromas' },
      image: [`${config.publicBaseUrl}/assets/products/catalog/${p.image}.webp`],
      ...(p.volume_ml ? { size: `${p.volume_ml} ml` } : {}),
      offers: {
        '@type': 'Offer', url, priceCurrency: 'AOA', price: (p.effective_price_cents / 100).toFixed(2),
        availability: p.availability === 'esgotado' ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock',
        seller: { '@type': 'Organization', name: 'Xcento Aromas' },
      },
    }, {
      '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Início', item: config.publicBaseUrl + '/' },
        { '@type': 'ListItem', position: 2, name: 'Loja', item: config.publicBaseUrl + '/loja' },
        { '@type': 'ListItem', position: 3, name: p.name, item: url },
      ],
    }],
  }, body);
}

export { raw };
