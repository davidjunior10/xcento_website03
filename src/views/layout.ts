// Estrutura comum das páginas: <head> (SEO, Open Graph), header, footer e scripts.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { config, ROOT } from '../config.ts';
import type { Ctx } from '../http.ts';
import { html, raw, jsonForScript, type SafeHtml } from './html.ts';
import { icon, diamond } from './icons.ts';

// Versão dos activos (hash do conteúdo de CSS e JS) para cache longa e invalidação correcta.
function assetVersion(): string {
  const h = createHash('sha256');
  try {
    for (const d of ['public/css', 'public/js']) {
      const dir = join(ROOT, d);
      for (const f of readdirSync(dir).sort()) h.update(readFileSync(join(dir, f)));
    }
  } catch {
    // Na Vercel os estáticos são servidos pela CDN e podem não estar junto da função: usa o commit.
    return (process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_DEPLOYMENT_ID || 'v1').slice(0, 10);
  }
  return h.digest('hex').slice(0, 10);
}

/** Aviso mostrado onde se grava algo, quando o site corre sem base de dados persistente. */
export function readOnlyNotice(): SafeHtml {
  if (!config.readOnlyCommerce) return html``;
  return html`<p class="note note--warn" role="status">${icon('chat')}<span>As encomendas e contas online ainda não estão activas nesta versão do site. Para encomendar, fale connosco pelo <a href="https://wa.me/${config.contact.whatsapp}" rel="noopener" target="_blank">WhatsApp</a> ou ligue ${config.contact.phones[0]}.</span></p>`;
}
const PROD_V = assetVersion();
/** Em produção a versão é fixa; em desenvolvimento é recalculada para reflectir edições sem reiniciar. */
const ver = (): string => (config.isProd ? PROD_V : assetVersion());

export type PageMeta = {
  title: string;
  description: string;
  path: string;              // caminho canónico
  image?: string;            // caminho relativo da imagem OG
  type?: 'website' | 'product';
  noindex?: boolean;
  jsonLd?: unknown[];
  bodyClass?: string;        // 'atrium' (escuro) | 'counter' (claro)
  scripts?: string[];        // módulos extra em /js
  mainClass?: string;
};

const NAV = [
  { href: '/loja', label: 'Loja' },
  { href: '/loja?categoria=difusores', label: 'Difusores' },
  { href: '/sobre', label: 'A Xcento' },
  { href: '/contactos', label: 'Contactos' },
];

export function layout(ctx: Ctx, meta: PageMeta, body: SafeHtml): string {
  const canonical = config.publicBaseUrl + meta.path;
  const ogImage = config.publicBaseUrl + (meta.image ?? '/assets/branding/og-default.jpg');
  const title = meta.title === 'Xcento Aromas' ? meta.title : `${meta.title} | Xcento Aromas`;
  const current = ctx.path;
  const scripts = ['app', ...(meta.scripts ?? [])];
  const isHome = current === '/';
  const V = ver();

  return '<!DOCTYPE html>' + html`
<html lang="pt-AO" class="no-js">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${title}</title>
<meta name="description" content="${meta.description}">
${meta.noindex ? raw('<meta name="robots" content="noindex, nofollow">') : html`<link rel="canonical" href="${canonical}">`}
<meta name="theme-color" content="#2B060C">
<meta name="csrf-token" content="${ctx.csrf}">
<meta property="og:site_name" content="Xcento Aromas">
<meta property="og:locale" content="pt_AO">
<meta property="og:type" content="${meta.type ?? 'website'}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${meta.description}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${ogImage}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<link rel="preload" href="/assets/fonts/tenor-sans-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/assets/fonts/jost-var-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/css/main.css?v=${V}">
${(meta.jsonLd ?? []).map((d) => html`<script type="application/ld+json" nonce="${ctx.nonce}">${jsonForScript(d)}</script>`)}
${scripts.map((s) => html`<script type="module" src="/js/${s}.js?v=${V}"></script>`)}
</head>
<body class="${meta.bodyClass ?? 'counter'}${isHome ? ' is-home' : ''}">
<a class="skip" href="#main">Saltar para o conteúdo</a>
<div class="env" aria-hidden="true"></div>
<header class="hdr" data-hdr>
  <div class="hdr__in">
    <button class="hdr__btn hdr__menu" type="button" data-menu-open aria-label="Abrir menu" aria-expanded="false" aria-controls="drawer-nav">${icon('menu')}</button>
    <a class="hdr__logo" href="/" aria-label="Xcento Aromas, página inicial">
      <img src="/assets/branding/logo-wordmark.webp" width="280" height="77" alt="Xcento Aromas">
    </a>
    <nav class="hdr__nav" aria-label="Principal">
      <ul>${NAV.map((n) => html`<li><a href="${n.href}"${current === n.href.split('?')[0] && !n.href.includes('?') ? raw(' aria-current="page"') : ''}>${diamond()}<span>${n.label}</span></a></li>`)}</ul>
    </nav>
    <div class="hdr__tools">
      <button class="hdr__btn" type="button" data-search-open aria-label="Pesquisar">${icon('search')}</button>
      <a class="hdr__btn hdr__acc" href="/conta" aria-label="${ctx.user ? 'A minha conta' : 'Entrar ou criar conta'}">${icon('user')}</a>
      <a class="hdr__btn" href="/favoritos" aria-label="Favoritos">${icon('heart')}<span class="badge" data-fav-count hidden></span></a>
      <button class="hdr__btn" type="button" data-cart-open aria-label="Carrinho">${icon('bag')}<span class="badge" data-cart-count hidden></span></button>
    </div>
  </div>
</header>

<div class="drawer drawer--nav" id="drawer-nav" data-drawer="nav" hidden>
  <div class="drawer__scrim" data-drawer-close></div>
  <div class="drawer__panel" role="dialog" aria-modal="true" aria-label="Menu">
    <button class="hdr__btn drawer__x" type="button" data-drawer-close aria-label="Fechar menu">${icon('close')}</button>
    <nav aria-label="Menu móvel"><ul class="drawer__nav">
      ${NAV.map((n) => html`<li><a href="${n.href}">${n.label}</a></li>`)}
      <li><a href="/favoritos">Favoritos</a></li>
      <li><a href="/conta">${ctx.user ? 'A minha conta' : 'Entrar'}</a></li>
    </ul></nav>
    <p class="drawer__foot"><a href="https://wa.me/${config.contact.whatsapp}" rel="noopener" target="_blank">${icon('chat')}<span>WhatsApp ${config.contact.phones[0]}</span></a></p>
  </div>
</div>

<div class="drawer drawer--cart" data-drawer="cart" hidden>
  <div class="drawer__scrim" data-drawer-close></div>
  <aside class="drawer__panel" role="dialog" aria-modal="true" aria-labelledby="cart-title">
    <div class="drawer__head">
      <h2 id="cart-title" class="h-caps">O seu carrinho</h2>
      <button class="hdr__btn" type="button" data-drawer-close aria-label="Fechar carrinho">${icon('close')}</button>
    </div>
    <div class="drawer__body" data-minicart aria-live="polite"></div>
  </aside>
</div>

<div class="search" data-search hidden>
  <div class="search__scrim" data-search-close></div>
  <div class="search__panel" role="dialog" aria-modal="true" aria-label="Pesquisar produtos">
    <form class="search__form" action="/loja" method="get" role="search">
      ${icon('search')}
      <label class="sr" for="search-q">Pesquisar</label>
      <input id="search-q" name="q" type="search" placeholder="Procure um aroma ou um formato" autocomplete="off" maxlength="60" data-search-input>
      <button class="hdr__btn" type="button" data-search-close aria-label="Fechar pesquisa">${icon('close')}</button>
    </form>
    <div class="search__results" data-search-results aria-live="polite"></div>
  </div>
</div>

<main id="main" tabindex="-1" class="${meta.mainClass ?? ''}">
${body}
</main>

<footer class="ftr">
  <div class="ftr__in">
    <div class="ftr__brand">
      <img src="/assets/branding/logo-lockup.webp" width="240" height="136" alt="Xcento Aromas" loading="lazy">
    </div>
    <nav class="ftr__col" aria-label="Loja">
      <h2 class="ftr__h">Loja</h2>
      <ul><li><a href="/loja">Toda a colecção</a></li><li><a href="/loja?categoria=difusores">Difusores em varetas</a></li><li><a href="/favoritos">Favoritos</a></li><li><a href="/carrinho">Carrinho</a></li></ul>
    </nav>
    <nav class="ftr__col" aria-label="Apoio ao cliente">
      <h2 class="ftr__h">Apoio</h2>
      <ul><li><a href="/entregas">Entregas</a></li><li><a href="/devolucoes">Devoluções</a></li><li><a href="/perguntas-frequentes">Perguntas frequentes</a></li><li><a href="/contactos">Contactos</a></li></ul>
    </nav>
    <nav class="ftr__col" aria-label="Xcento">
      <h2 class="ftr__h">Xcento</h2>
      <ul><li><a href="/sobre">A Xcento</a></li><li><a href="/privacidade">Privacidade</a></li><li><a href="/termos">Termos e condições</a></li><li><a href="/conta">A minha conta</a></li></ul>
    </nav>
    <div class="ftr__col ftr__col--contact">
      <h2 class="ftr__h">Fale connosco</h2>
      <ul class="ftr__contact">
        ${config.contact.phones.map((p) => html`<li><a href="tel:${p.replace(/\s/g, '')}">${icon('phone')}<span>${p}</span></a></li>`)}
        <li><a href="https://wa.me/${config.contact.whatsapp}" rel="noopener" target="_blank">${icon('chat')}<span>WhatsApp</span></a></li>
        <li><a href="${config.contact.instagram}" rel="noopener" target="_blank">${icon('instagram')}<span>@xcento.ao</span></a></li>
      </ul>
    </div>
  </div>
  <div class="ftr__base">
    <p>© ${new Date().getFullYear()} Xcento Aromas. Angola.</p>
    <p>Preços em kwanzas (Kz).</p>
  </div>
</footer>
<div class="toast" data-toast role="status" aria-live="polite" hidden></div>
</body>
</html>`.value;
}
