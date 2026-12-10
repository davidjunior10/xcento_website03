// Homepage: hero com scrub do vídeo por scroll e o átrio da marca.
import { config } from '../config.ts';
import type { Ctx } from '../http.ts';
import type { Product } from '../db/catalog.ts';
import { html, raw, kz, type SafeHtml } from './html.ts';
import { icon, diamond } from './icons.ts';
import { layout } from './layout.ts';
import { productCard } from './shop.ts';

// Condição do hero estático (tem de coincidir EXACTAMENTE com public/js/hero.js e o CSS).
// Em todos os outros casos (desktop, tablet, telemóvel, ao alto ou deitado) o vídeo avança com o scroll.
export const HERO_GATES = '(prefers-reduced-motion: reduce)';

const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

/** Texto dividido em palavras para as entradas coreografadas (a frase completa fica para leitores de ecrã). */
function split(text: string, cls = ''): SafeHtml {
  return html`<span class="sr">${text}</span><span class="split ${cls}" aria-hidden="true">${text.split(' ').map((w, i) => html`<span class="w" data-i="${i}">${w}</span> `)}</span>`;
}

function hero(): SafeHtml {
  return html`
<section class="hero" data-hero aria-label="Apresentação Xcento Aromas">
  <div class="hero__stage" data-stage>
    <div class="hero__glow" aria-hidden="true"></div>

    <div class="hero__frame" data-frame aria-hidden="true">
      <div class="hero__poster" data-poster></div>
      <video class="hero__video" data-video preload="none" muted playsinline tabindex="-1" aria-hidden="true" disablepictureinpicture></video>
      <picture class="hero__static">
        <source media="${HERO_GATES}" srcset="/assets/videos/hero-ending.webp">
        <img src="${PIXEL}" alt="" width="720" height="1280" decoding="async">
      </picture>
      <svg class="hero__ring" data-ring viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="20" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="126"/></svg>
    </div>

    <div class="band band--open" data-band data-a="0" data-b="0.2" data-fx="drift">
      <div class="band__l"><img class="band__logo" src="/assets/branding/logo-lockup.webp" width="360" height="204" alt="Xcento Aromas"></div>
      <div class="band__r">
        <p class="band__t">${split('A casa ganha uma assinatura.')}</p>
        <p class="band__s">Difusores de aromas em varetas.</p>
      </div>
    </div>

    <div class="band" data-band data-a="0.24" data-b="0.46" data-fx="weave">
      <div class="band__l"><p class="band__t band__t--xl">${split('Ouro líquido.')}</p></div>
      <div class="band__r"><p class="band__s band__s--lg">Vidro transparente, tampa dourada e um laço de gorgorão em cada frasco.</p></div>
    </div>

    <div class="band" data-band data-a="0.5" data-b="0.72" data-fx="depth">
      <div class="band__l"><p class="band__t band__t--xl">${split('Aroma contínuo,')}</p></div>
      <div class="band__r"><p class="band__t band__t--xl">${split('sem chama, sem fios.')}</p></div>
    </div>

    <div class="band band--settle" data-band data-a="0.78" data-b="1" data-fx="rise">
      <div class="band__l">
        <h1 class="band__t band__t--xl">${split('Liberte o aroma.')}</h1>
      </div>
      <div class="band__r">
        <p class="band__s band__s--lg band__sub">Quatro difusores, de 130 a 270 ml, para cada divisão da casa.</p>
        <p class="band__cta">
          <a class="btn btn--gold" href="/loja">Ver a colecção ${icon('arrow')}</a>
          <a class="btn btn--line" href="/produto/black-orkid">Black Orkid</a>
        </p>
      </div>
    </div>

    <div class="hero__rail" aria-hidden="true"><span class="hero__rail-fill" data-rail></span>${diamond('hero__rail-dmd')}</div>
    <p class="hero__cue" data-cue aria-hidden="true"><span>Deslize</span><span class="hero__cue-line"></span></p>
  </div>
</section>`;
}

function collection(products: Product[]): SafeHtml {
  const [lead, ...rest] = products;
  if (!lead) return html``;
  return html`
<section class="coll" aria-labelledby="coll-h">
  <div class="coll__head" data-reveal>
    <h2 id="coll-h" class="h-display">Quatro aromas.<br>Quatro formatos.</h2>
    <p class="coll__lede">Do Black Bonsoir de 270 ml para a sala ao Cristal Love de 130 ml para a mesa de cabeceira. Escolha pelo espaço e pelo frasco que quer ver todos os dias.</p>
    <a class="link-arrow" href="/loja">Ver toda a colecção ${icon('arrow')}</a>
  </div>
  <div class="coll__grid">
    <div class="coll__lead">${productCard(lead, { sizes: '(max-width: 600px) 74vw, (max-width: 900px) 50vw, 46vw' })}</div>
    ${rest.map((p) => html`<div class="coll__item">${productCard(p)}</div>`)}
  </div>
  <p class="coll__hint" aria-hidden="true">Deslize para ver a colecção</p>
</section>`;
}

function editorial(p: Product | undefined): SafeHtml {
  if (!p) return html``;
  return html`
<section class="edit" aria-labelledby="edit-h">
  <figure class="edit__fig" data-reveal>
    <img src="/assets/videos/hero-still.webp" width="720" height="1280" alt="${p.name} entre orquídeas vinho e luz dourada" loading="lazy" decoding="async" data-parallax>
  </figure>
  <div class="edit__text" data-reveal>
    <h2 id="edit-h" class="h-display">${p.name}</h2>
    <p class="edit__meta">${diamond()}<span>Difusor em varetas, ${p.volume_ml} ml</span></p>
    <p class="edit__lede">${p.description}</p>
    <p class="edit__price">${kz(p.effective_price_cents)}</p>
    <p class="edit__cta">
      <button class="btn btn--gold" type="button" data-add="${p.slug}">${icon('bag')}<span>Adicionar ao carrinho</span></button>
      <a class="btn btn--line" href="/produto/${p.slug}">Ver detalhes</a>
    </p>
  </div>
</section>`;
}

function ritual(products: Product[]): SafeHtml {
  return html`
<section class="ritual" data-ritual aria-labelledby="ritual-h">
  <div class="ritual__mist" aria-hidden="true" data-mist></div>
  <h2 id="ritual-h" class="h-display h-display--sm">Escolha o ambiente</h2>
  <p class="ritual__lede">Mantenha premido para acender a colecção.</p>
  <ul class="ritual__row">
    ${products.map((p, i) => html`<li class="ritual__item" data-ritual-item="${i}">
      <a href="/produto/${p.slug}">
        <img src="/assets/products/transparent/${p.image}.webp" alt="" width="300" height="560" loading="lazy" decoding="async">
        <span class="ritual__name">${p.name}</span>
        <span class="ritual__ml">${p.volume_ml} ml</span>
      </a>
    </li>`)}
  </ul>
  <button class="ritual__btn" type="button" data-hold aria-describedby="ritual-help">
    <svg viewBox="0 0 64 64" aria-hidden="true"><circle class="ritual__track" cx="32" cy="32" r="29"/><circle class="ritual__prog" data-hold-prog cx="32" cy="32" r="29"/></svg>
    ${diamond('ritual__dmd')}
    <span class="sr">Acender a colecção</span>
  </button>
  <p id="ritual-help" class="ritual__help" data-hold-help>Prima e mantenha premido</p>
</section>`;
}

function promises(): SafeHtml {
  return html`
<section class="prom" aria-labelledby="prom-h">
  <h2 id="prom-h" class="sr">Como funciona a compra</h2>
  <ol class="prom__list">
    <li data-reveal>${icon('check')}<h3 class="h-caps">Encomende online</h3><p>Escolha os difusores e indique a morada. A equipa Xcento confirma a encomenda e o custo de entrega consigo.</p></li>
    <li data-reveal>${icon('shield')}<h3 class="h-caps">Pague com confiança</h3><p>Pagamento por transferência bancária, com a referência da sua encomenda. Não pedimos nem guardamos dados de cartão.</p></li>
    <li data-reveal>${icon('chat')}<h3 class="h-caps">Fale com pessoas</h3><p>Dúvidas sobre um aroma ou uma entrega? Escreva para o WhatsApp ${config.contact.phones[0]}.</p></li>
  </ol>
</section>`;
}

function newsletter(): SafeHtml {
  return html`
<section class="news" aria-labelledby="news-h">
  <div class="news__in" data-reveal>
    <h2 id="news-h" class="h-display h-display--sm">Novos aromas, primeiro aqui.</h2>
    <p>Receba as novidades e campanhas da Xcento. Só e-mails da Xcento, nunca partilhados.</p>
    <form class="news__form" data-form="/api/newsletter" novalidate>
      <label class="field field--dark">
        <span>E-mail</span>
        <input type="email" name="email" autocomplete="email" required maxlength="254" inputmode="email">
        <b class="field__err" data-err="email"></b>
      </label>
      <label class="check check--dark"><input type="checkbox" name="consent" value="1" required><span>Aceito receber e-mails da Xcento. Posso pedir para sair a qualquer momento. <a href="/privacidade">Privacidade</a></span></label>
      <b class="field__err" data-err="consent"></b>
      <button class="btn btn--gold" type="submit">Subscrever</button>
      <p class="form-msg" data-form-msg role="status"></p>
    </form>
  </div>
</section>`;
}

export function homePage(ctx: Ctx, featured: Product[], all: Product[], news: Product[]): string {
  const orkid = all.find((p) => p.slug === 'black-orkid');
  const body = html`
${hero()}
<div class="atrium-to-counter">
  ${collection(featured.length >= 4 ? featured : all)}
</div>
${news.length ? html`<section class="coll coll--new" aria-labelledby="new-h"><div class="coll__head"><h2 id="new-h" class="h-display h-display--sm">Novidades</h2></div><div class="grid">${news.map((p) => productCard(p))}</div></section>` : ''}
${editorial(orkid)}
${ritual(all)}
${promises()}
${newsletter()}`;

  return layout(ctx, {
    title: 'Xcento Aromas',
    description: 'Difusores de aromas em varetas para a casa: Black Bonsoir, Red Hipnoz, Black Orkid e Cristal Love. Loja online da Xcento Aromas, Angola.',
    path: '/',
    bodyClass: 'atrium',
    scripts: ['hero', 'home'],
    jsonLd: [{
      '@context': 'https://schema.org', '@type': 'Organization', name: 'Xcento Aromas', url: config.publicBaseUrl,
      logo: config.publicBaseUrl + '/assets/icons/icon-512.png', sameAs: [config.contact.instagram],
      contactPoint: config.contact.phones.map((t) => ({ '@type': 'ContactPoint', telephone: t.replace(/\s/g, ''), contactType: 'customer service', areaServed: 'AO', availableLanguage: 'Portuguese' })),
    }, {
      '@context': 'https://schema.org', '@type': 'WebSite', name: 'Xcento Aromas', url: config.publicBaseUrl,
      potentialAction: { '@type': 'SearchAction', target: `${config.publicBaseUrl}/loja?q={search_term_string}`, 'query-input': 'required name=search_term_string' },
    }],
  }, body);
}

export { raw };
