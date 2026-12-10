// Núcleo do cliente: pedidos à API com CSRF, carrinho e favoritos, gavetas, pesquisa,
// formulários genéricos, entradas por IntersectionObserver e avisos.
// Os módulos de página (carregados depois deste, por ordem) usam window.XC.

const doc = document.documentElement;
doc.classList.remove('no-js');
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const KZ = new Intl.NumberFormat('pt-AO', { style: 'currency', currency: 'AOA', minimumFractionDigits: 2 });
const kz = (cents) => KZ.format(cents / 100);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
// Dispositivos modestos ou em poupança de dados: menos camadas animadas (ver .lite no CSS).
const conn = navigator.connection;
const lite = Boolean(conn?.saveData) || (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 2;
if (lite) doc.classList.add('lite');
const touch = matchMedia('(pointer: coarse)');

/** Cria texto seguro: nunca inserimos HTML vindo da rede. */
function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) n.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return n;
}
/** Ícones desenhados (o mesmo traço dos ícones do servidor), construídos elemento a elemento. */
const ICONS = {
  trash: ['M4.5 6.5h15M9.5 6.5V4.5h5v2M6.5 6.5l1 13h9l1-13M10 10v6M14 10v6'],
  minus: ['M5 12h14'],
  plus: ['M12 5v14M5 12h14'],
  check: ['M4.5 12.5l5 5 10-11'],
  bag: ['M5 8.5h14l-1 11.5H6L5 8.5Z', 'M9 8.5V7a3 3 0 0 1 6 0v1.5'],
};
const SVG = 'http://www.w3.org/2000/svg';
function icon(name) {
  const svg = document.createElementNS(SVG, 'svg');
  for (const [k, v] of Object.entries({ class: 'i', viewBox: '0 0 24 24', width: '24', height: '24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  for (const d of ICONS[name] ?? []) { const p = document.createElementNS(SVG, 'path'); p.setAttribute('d', d); svg.append(p); }
  return svg;
}

// ---------- API ----------
const csrf = () => $('meta[name="csrf-token"]')?.content ?? '';
async function api(path, { method = 'GET', body } = {}) {
  const opts = { method, credentials: 'same-origin', headers: { Accept: 'application/json' } };
  if (method !== 'GET') opts.headers['X-CSRF-Token'] = csrf();
  if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
  let res;
  try { res = await fetch(path, opts); } catch {
    const e = new Error('Sem ligação. Verifique a internet e tente novamente.'); e.status = 0; throw e;
  }
  let data = null;
  try { data = await res.json(); } catch { /* resposta sem corpo JSON */ }
  if (!res.ok) {
    const e = new Error(data?.error ?? 'Não foi possível concluir o pedido.');
    e.status = res.status; e.fields = data?.fields ?? null; throw e;
  }
  return data ?? {};
}

// ---------- aviso ----------
const toastEl = $('[data-toast]');
let toastTimer = 0;
function toast(message, link) {
  if (!toastEl) return;
  toastEl.replaceChildren(icon('check'), el('span', { text: message }), link ? el('a', { href: link.href, text: link.label }) : '');
  toastEl.hidden = false;
  requestAnimationFrame(() => toastEl.classList.add('is-on'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.classList.remove('is-on'); setTimeout(() => { toastEl.hidden = true; }, 400); }, 4200);
}

// ---------- produtos (cache por sessão de página) ----------
const productCache = new Map();
async function products(slugs) {
  const missing = slugs.filter((s) => !productCache.has(s));
  if (missing.length) {
    const { items } = await api(`/api/products?slugs=${encodeURIComponent(missing.join(','))}`);
    for (const p of items) productCache.set(p.slug, p);
    for (const s of missing) if (!productCache.has(s)) productCache.set(s, null);
  }
  return slugs.map((s) => productCache.get(s)).filter(Boolean);
}

// ---------- carrinho (localStorage; preços sempre recalculados no servidor) ----------
const CART_KEY = 'xc_cart_v1';
const SLUG = /^[a-z0-9-]{1,60}$/;
const MAX_QTY = 10;
const cartSubs = new Set();
function readCart() {
  try {
    const raw = JSON.parse(localStorage.getItem(CART_KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter((l) => l && SLUG.test(l.slug) && Number.isInteger(l.qty) && l.qty > 0).slice(0, 20).map((l) => ({ slug: l.slug, qty: Math.min(MAX_QTY, l.qty) }));
  } catch { return []; }
}
function writeCart(lines) {
  try { localStorage.setItem(CART_KEY, JSON.stringify(lines)); } catch { /* armazenamento cheio ou bloqueado */ }
  renderCounts();
  cartSubs.forEach((fn) => fn(lines));
}
const cart = {
  lines: readCart,
  count: () => readCart().reduce((s, l) => s + l.qty, 0),
  add(slug, qty = 1) {
    const lines = readCart();
    const l = lines.find((x) => x.slug === slug);
    if (l) l.qty = Math.min(MAX_QTY, l.qty + qty); else lines.push({ slug, qty: Math.min(MAX_QTY, qty) });
    writeCart(lines.slice(0, 20));
  },
  set(slug, qty) {
    const lines = readCart().map((l) => (l.slug === slug ? { ...l, qty: Math.max(1, Math.min(MAX_QTY, qty)) } : l));
    writeCart(lines);
  },
  remove(slug) { writeCart(readCart().filter((l) => l.slug !== slug)); },
  clear() { writeCart([]); },
  subscribe(fn) { cartSubs.add(fn); return () => cartSubs.delete(fn); },
};
addEventListener('storage', (e) => { if (e.key === CART_KEY) { renderCounts(); cartSubs.forEach((fn) => fn(readCart())); } });

// ---------- favoritos (no dispositivo; na conta quando há sessão) ----------
const FAV_KEY = 'xc_fav_v1';
let favServer = null; // null = sem sessão
const favSubs = new Set();
function readLocalFav() {
  try { const a = JSON.parse(localStorage.getItem(FAV_KEY) ?? '[]'); return Array.isArray(a) ? a.filter((s) => SLUG.test(s)).slice(0, 50) : []; } catch { return []; }
}
const fav = {
  list: () => (favServer ?? readLocalFav()),
  has: (slug) => fav.list().includes(slug),
  async toggle(slug) {
    const on = !fav.has(slug);
    if (favServer) {
      await api(`/api/favorites/${encodeURIComponent(slug)}`, { method: on ? 'PUT' : 'DELETE' });
      favServer = on ? [...favServer, slug] : favServer.filter((s) => s !== slug);
    } else {
      const l = readLocalFav();
      try { localStorage.setItem(FAV_KEY, JSON.stringify(on ? [...l, slug] : l.filter((s) => s !== slug))); } catch { /* sem armazenamento */ }
    }
    renderFav();
    return on;
  },
  subscribe(fn) { favSubs.add(fn); },
};
async function syncFavorites() {
  try {
    const { items } = await api('/api/favorites');
    if (items === null) return;
    const local = readLocalFav();
    if (local.length) {
      await api('/api/favorites/merge', { method: 'POST', body: { slugs: local.map((slug) => ({ slug })) } });
      localStorage.removeItem(FAV_KEY);
      favServer = [...new Set([...items, ...local])];
    } else favServer = items;
  } catch { /* fica com os favoritos locais */ }
  renderFav();
}
function renderFav() {
  const list = fav.list();
  for (const b of $$('[data-fav]')) b.setAttribute('aria-pressed', String(list.includes(b.dataset.fav)));
  for (const c of $$('[data-fav-count]')) { c.textContent = String(list.length); c.hidden = list.length === 0; }
  favSubs.forEach((fn) => fn(list));
}

function renderCounts() {
  const n = cart.count();
  for (const c of $$('[data-cart-count]')) {
    const prev = c.textContent;
    c.textContent = String(n); c.hidden = n === 0;
    if (prev && prev !== String(n) && !reduced.matches) { c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump'); }
  }
}

// ---------- gavetas ----------
let lastFocus = null;
function openLayer(layer) {
  lastFocus = document.activeElement;
  layer.hidden = false;
  document.body.style.overflow = 'hidden';
  requestAnimationFrame(() => layer.classList.add('is-open'));
  const first = layer.querySelector('input, [data-drawer-close], [data-search-close], a, button');
  setTimeout(() => first?.focus(), 60);
  layer.addEventListener('keydown', trap);
}
function closeLayer(layer) {
  if (!layer || layer.hidden) return;
  layer.classList.remove('is-open');
  layer.removeEventListener('keydown', trap);
  document.body.style.overflow = '';
  setTimeout(() => { layer.hidden = true; }, reduced.matches ? 0 : 420);
  lastFocus?.focus?.();
  $$('[aria-expanded="true"]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
}
function trap(e) {
  const layer = e.currentTarget;
  if (e.key === 'Escape') { closeLayer(layer); return; }
  if (e.key !== 'Tab') return;
  const f = $$('a[href], button:not([disabled]), input:not([type="hidden"]), select, textarea', layer).filter((x) => x.offsetParent !== null);
  if (!f.length) return;
  if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
  else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
}
const navDrawer = $('[data-drawer="nav"]');
const cartDrawer = $('[data-drawer="cart"]');
$('[data-menu-open]')?.addEventListener('click', (e) => { e.currentTarget.setAttribute('aria-expanded', 'true'); openLayer(navDrawer); });
$('[data-cart-open]')?.addEventListener('click', () => openCart());
for (const d of [navDrawer, cartDrawer]) d?.addEventListener('click', (e) => { if (e.target.closest('[data-drawer-close]')) closeLayer(d); });

// mini-carrinho
const mini = $('[data-minicart]');
async function renderMini() {
  if (!mini) return;
  const lines = readCart();
  if (!lines.length) {
    mini.replaceChildren(el('div', { class: 'mini__empty' }, el('p', { text: 'O seu carrinho está vazio.' }), el('a', { class: 'btn btn--primary', href: '/loja', text: 'Ver a colecção' })));
    return;
  }
  let prods = [];
  try { prods = await products(lines.map((l) => l.slug)); } catch { /* sem rede: mostra o que houver */ }
  const bySlug = new Map(prods.map((p) => [p.slug, p]));
  let sub = 0;
  const rows = lines.map((l) => {
    const p = bySlug.get(l.slug);
    if (!p) return null;
    sub += p.effectivePrice * l.qty;
    return el('li', { class: 'mini__row' },
      el('img', { src: `/assets/products/catalog/${p.image}-600.webp`, alt: '', width: 64, height: 80, loading: 'lazy' }),
      el('div', {}, el('a', { class: 'mini__name', href: `/produto/${p.slug}`, text: p.name }), el('p', { class: 'mini__meta', text: `${l.qty} × ${kz(p.effectivePrice)}` })),
      el('button', { class: 'hdr__btn', type: 'button', 'aria-label': `Retirar ${p.name}`, onclick: () => cart.remove(p.slug) }, icon('trash')));
  }).filter(Boolean);
  mini.replaceChildren(
    el('ul', { class: 'mini' }, rows),
    el('div', { class: 'mini__foot' },
      el('p', { class: 'mini__sub' }, el('span', { text: 'Subtotal' }), el('strong', { text: kz(sub) })),
      el('p', { class: 'fine', text: 'Entrega confirmada pela equipa depois da encomenda.' }),
      el('a', { class: 'btn btn--primary btn--block', href: '/checkout', text: 'Finalizar encomenda' }),
      el('a', { class: 'btn btn--ghost btn--block', href: '/carrinho', text: 'Ver carrinho' })),
  );
}
function openCart() {
  renderMini();
  $('[data-cart-open]')?.setAttribute('aria-expanded', 'true');
  openLayer(cartDrawer);
}
cart.subscribe(() => { if (cartDrawer && !cartDrawer.hidden) renderMini(); });

// ---------- pesquisa ----------
const search = $('[data-search]');
const sInput = $('[data-search-input]');
const sResults = $('[data-search-results]');
$('[data-search-open]')?.addEventListener('click', () => { openLayer(search); setTimeout(() => sInput?.focus(), 80); });
search?.addEventListener('click', (e) => { if (e.target.closest('[data-search-close]')) closeLayer(search); });
let sTimer = 0; let sSeq = 0;
sInput?.addEventListener('input', () => {
  clearTimeout(sTimer);
  const q = sInput.value.trim();
  if (q.length < 2) { sResults.replaceChildren(); return; }
  sTimer = setTimeout(async () => {
    const seq = ++sSeq;
    try {
      const { items } = await api(`/api/products?q=${encodeURIComponent(q.slice(0, 60))}`);
      if (seq !== sSeq) return;
      if (!items.length) { sResults.replaceChildren(el('p', { class: 'search__none', text: `Nenhum aroma encontrado para “${q}”.` })); return; }
      sResults.replaceChildren(...items.map((p) => el('a', { class: 'sres', href: `/produto/${p.slug}` },
        el('img', { src: `/assets/products/catalog/${p.image}-600.webp`, alt: '', width: 56, height: 70 }),
        el('span', {}, el('span', { class: 'sres__name', text: p.name }), el('br'), el('span', { class: 'sres__meta', text: `${p.categoryName}${p.volumeMl ? ` · ${p.volumeMl} ml` : ''}` })),
        el('span', { class: 'sres__price', text: kz(p.effectivePrice) }))));
    } catch { /* silencioso: o formulário continua a funcionar sem sugestões */ }
  }, 180);
});
addEventListener('keydown', (e) => {
  if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName ?? '') && search?.hidden) { e.preventDefault(); openLayer(search); }
});

// ---------- adicionar ao carrinho e favoritos (delegação) ----------
document.addEventListener('click', async (e) => {
  const add = e.target.closest('[data-add]');
  if (add && !add.disabled) {
    e.preventDefault();
    cart.add(add.dataset.add, 1);
    const name = add.closest('[data-product]')?.querySelector('.card__name')?.textContent?.trim();
    toast(name ? `${name} foi adicionado ao carrinho.` : 'Adicionado ao carrinho.', { href: '/carrinho', label: 'Ver carrinho' });
    return;
  }
  const f = e.target.closest('[data-fav]');
  if (f) {
    e.preventDefault();
    try {
      const on = await fav.toggle(f.dataset.fav);
      toast(on ? 'Guardado nos favoritos.' : 'Retirado dos favoritos.', on ? { href: '/favoritos', label: 'Ver favoritos' } : null);
    } catch (err) { toast(err.message); }
    return;
  }
  const out = e.target.closest('[data-logout]');
  if (out) {
    try { const r = await api('/api/auth/logout', { method: 'POST', body: {} }); location.assign(r.next ?? '/'); } catch (err) { toast(err.message); }
  }
});

// ---------- formulários genéricos ----------
function serialize(form) {
  const out = {};
  for (const f of form.elements) {
    if (!f.name || f.disabled) continue;
    if (f.type === 'checkbox') out[f.name] = f.checked;
    else if (f.type === 'radio') { if (f.checked) out[f.name] = f.value; }
    else if (f.tagName !== 'BUTTON') out[f.name] = f.value.trim();
  }
  if (form.dataset.next) out.next = form.dataset.next;
  return out;
}
function showErrors(form, fields, message) {
  for (const b of $$('[data-err]', form)) { b.textContent = ''; b.closest('.field, .select')?.classList.remove('has-err'); }
  for (const [k, v] of Object.entries(fields ?? {})) {
    const b = $(`[data-err="${CSS.escape(k)}"]`, form);
    if (b) { b.textContent = v; b.closest('.field, .select')?.classList.add('has-err'); }
  }
  const msg = $('[data-form-msg]', form);
  if (msg) { msg.textContent = message ?? ''; msg.className = `form-msg${message ? ' is-err' : ''}`; }
  const firstBad = $('.has-err input, .has-err select, .has-err textarea', form);
  firstBad?.focus();
}
for (const form of $$('form[data-form]')) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('[type="submit"]');
    if (btn?.classList.contains('is-busy')) return;
    btn?.classList.add('is-busy');
    showErrors(form, {}, '');
    try {
      const res = await api(form.dataset.form, { method: form.dataset.method ?? 'POST', body: serialize(form) });
      const msg = $('[data-form-msg]', form);
      if (res.message && msg) { msg.textContent = res.message; msg.className = 'form-msg is-ok'; }
      if ('reset' in form.dataset) form.reset();
      if ('reload' in form.dataset) { setTimeout(() => location.reload(), res.message ? 600 : 0); return; }
      if (res.next) { setTimeout(() => location.assign(res.next), res.message ? 1200 : 0); return; }
    } catch (err) {
      showErrors(form, err.fields, err.message);
    } finally {
      btn?.classList.remove('is-busy');
    }
  });
}
// apagar morada (com confirmação)
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-del-address]');
  if (!b) return;
  if (!confirm('Remover esta morada?')) return;
  try { await api(`/api/account/addresses/${encodeURIComponent(b.dataset.delAddress)}`, { method: 'DELETE' }); location.reload(); } catch (err) { toast(err.message); }
});
// ordenação do catálogo aplica-se sem botão
for (const f of $$('form[data-autosubmit]')) f.addEventListener('change', () => f.requestSubmit ? f.requestSubmit() : f.submit());

// ---------- entradas ----------
const revealIO = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
  for (const en of entries) {
    if (!en.isIntersecting) continue;
    en.target.classList.add('in');
    revealIO.unobserve(en.target);
    // retira os atrasos em escada quando a entrada termina (o hover deixa de esperar)
    setTimeout(() => en.target.classList.add('settled'), 1400);
  }
}, { rootMargin: '0px 0px -8% 0px', threshold: .12 }) : null;
function observeReveals(root = document) {
  for (const n of $$('[data-reveal]:not(.in)', root)) { if (revealIO && !reduced.matches) revealIO.observe(n); else n.classList.add('in'); }
}
observeReveals();

// ---------- cabeçalho sobre o hero ----------
const hdr = $('[data-hdr]');
if (hdr && document.body.classList.contains('is-home')) {
  let solid = null;
  const check = () => { const s = scrollY > innerHeight * .6; if (s !== solid) { solid = s; hdr.classList.toggle('is-solid', s); } };
  addEventListener('scroll', check, { passive: true }); check();
}

// pausa as animações em separadores escondidos
document.addEventListener('visibilitychange', () => document.body.classList.toggle('paused', document.hidden));

renderCounts();
renderFav();
syncFavorites();

window.XC = Object.freeze({ $, $$, el, icon, kz, api, toast, cart, fav, products, observeReveals, reduced, lite, touch, productCard: null });
