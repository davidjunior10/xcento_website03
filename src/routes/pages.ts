// Páginas renderizadas no servidor.
import { db } from '../db/index.ts';
import { listProducts, getProductBySlug, relatedProducts, listCategories, SORT_KEYS, type SortKey, type Product } from '../db/catalog.ts';
import { getOrderForUser, getOrderForGuest, listOrdersForUser, adminListOrders, adminGetOrder } from '../db/orders.ts';
import { enabledProviders, getProvider } from '../payments/index.ts';
import { config } from '../config.ts';
import { html as sendHtml, send, redirect, COOKIE, HttpError, type Router, type Ctx } from '../http.ts';
import { requireAdmin } from '../security/session.ts';
import { safeNext } from '../security/validate.ts';
import { homePage } from '../views/home.ts';
import { catalogPage, productPage } from '../views/shop.ts';
import { cartPage, favoritesPage, checkoutPage, orderPage } from '../views/commerce.ts';
import { loginPage, registerPage, forgotPage, resetPage, dashboardPage, ordersPage, addressesPage } from '../views/account.ts';
import { adminOrdersPage, adminOrderPage, adminProductsPage, adminMessagesPage } from '../views/admin.ts';
import { aboutPage, contactPage, faqPage, deliveryPage, returnsPage, privacyPage, termsPage } from '../views/info.ts';
import type { ProductRow } from '../db/catalog.ts';
import { decorate } from '../db/catalog.ts';

async function userAddresses(userId: string) {
  return await db.all('SELECT id, label, recipient, phone, province, municipality, neighborhood, street, reference FROM addresses WHERE user_id = ? ORDER BY created_at', userId) as {
    id: string; label: string; recipient: string; phone: string; province: string; municipality: string; neighborhood: string; street: string; reference: string;
  }[];
}

/** Cookie com os tokens das encomendas de visitante deste navegador ("codigo.token", até 5). */
export function guestOrderTokens(ctx: Ctx): Map<string, string> {
  const m = new Map<string, string>();
  for (const part of (ctx.cookies[COOKIE.guestOrders] ?? '').split('|').slice(0, 5)) {
    const [code, token] = part.split('.');
    if (code && token && /^XC-[A-Z0-9]{8}$/.test(code) && /^[A-Za-z0-9_-]{43}$/.test(token)) m.set(code, token);
  }
  return m;
}

function loginRedirect(ctx: Ctx): void {
  redirect(ctx, `/conta/entrar?next=${encodeURIComponent(ctx.path)}`);
}

export function registerPages(r: Router): void {
  r.get('/', async (ctx) => {
    const all = (await listProducts({ perPage: 48 })).items;
    sendHtml(ctx, 200, homePage(ctx, all.filter((p) => p.featured), all, all.filter((p) => p.is_new)));
  });

  r.get('/loja', async (ctx) => {
    const sp = ctx.url.searchParams;
    const sortRaw = sp.get('ordem') ?? '';
    const sort: SortKey = (SORT_KEYS as string[]).includes(sortRaw) ? sortRaw as SortKey : 'relevancia';
    const category = (sp.get('categoria') ?? '').replace(/[^a-z0-9-]/g, '').slice(0, 40);
    const q = (sp.get('q') ?? '').trim().slice(0, 60);
    const page = Math.max(1, Math.min(1000, Number.parseInt(sp.get('pagina') ?? '1', 10) || 1));
    const res = await listProducts({ q, category, sort, page });
    sendHtml(ctx, 200, catalogPage(ctx, { ...res, q, category, sort, categories: await listCategories() }));
  });

  r.get('/produto/:slug', async (ctx) => {
    const p = await getProductBySlug(ctx.params.slug);
    if (!p) throw new HttpError(404, 'Este produto não existe ou já não está disponível.');
    sendHtml(ctx, 200, productPage(ctx, p, await relatedProducts(p)));
  });

  r.get('/carrinho', async (ctx) => sendHtml(ctx, 200, cartPage(ctx)));
  r.get('/favoritos', async (ctx) => sendHtml(ctx, 200, favoritesPage(ctx)));
  r.get('/checkout', async (ctx) => sendHtml(ctx, 200, checkoutPage(ctx, enabledProviders(), ctx.user ? await userAddresses(ctx.user.id) : [])));

  // Confirmação/consulta de encomenda: dono autenticado ou visitante com token neste navegador.
  r.get('/encomenda/:code', async (ctx) => {
    const code = ctx.params.code;
    let o = ctx.user ? await getOrderForUser(code, ctx.user.id) : null;
    if (!o) {
      const t = guestOrderTokens(ctx).get(code);
      if (t) o = await getOrderForGuest(code, t);
    }
    if (!o) throw new HttpError(404, 'Encomenda não encontrada.');
    const provider = getProvider(o.payment_method);
    const instr = provider ? provider.instructions({ code: o.code, totalCents: o.total_cents, deliveryPending: o.delivery_cents === null }) : null;
    sendHtml(ctx, 200, orderPage(ctx, o, instr, ctx.url.searchParams.get('nova') === '1'));
  });

  // Conta
  r.get('/conta/entrar', async (ctx) => {
    const next = safeNext(ctx.url.searchParams.get('next'));
    if (ctx.user) return redirect(ctx, next);
    sendHtml(ctx, 200, loginPage(ctx, next));
  });
  r.get('/conta/registo', async (ctx) => {
    const next = safeNext(ctx.url.searchParams.get('next'));
    if (ctx.user) return redirect(ctx, next);
    sendHtml(ctx, 200, registerPage(ctx, next));
  });
  r.get('/conta/recuperar', async (ctx) => sendHtml(ctx, 200, forgotPage(ctx)));
  r.get('/conta/redefinir', async (ctx) => {
    const token = ctx.url.searchParams.get('token') ?? '';
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new HttpError(404, 'Ligação inválida ou expirada.');
    sendHtml(ctx, 200, resetPage(ctx, token));
  });
  r.get('/conta', async (ctx) => {
    if (!ctx.user) return loginRedirect(ctx);
    sendHtml(ctx, 200, dashboardPage(ctx, await listOrdersForUser(ctx.user.id)));
  });
  r.get('/conta/encomendas', async (ctx) => {
    if (!ctx.user) return loginRedirect(ctx);
    sendHtml(ctx, 200, ordersPage(ctx, await listOrdersForUser(ctx.user.id)));
  });
  r.get('/conta/encomendas/:code', async (ctx) => {
    if (!ctx.user) return loginRedirect(ctx);
    const o = await getOrderForUser(ctx.params.code, ctx.user.id);
    if (!o) throw new HttpError(404, 'Encomenda não encontrada.');
    const provider = getProvider(o.payment_method);
    sendHtml(ctx, 200, orderPage(ctx, o, provider ? provider.instructions({ code: o.code, totalCents: o.total_cents, deliveryPending: o.delivery_cents === null }) : null, false));
  });
  r.get('/conta/moradas', async (ctx) => {
    if (!ctx.user) return loginRedirect(ctx);
    sendHtml(ctx, 200, addressesPage(ctx, await userAddresses(ctx.user.id)));
  });

  // Administração (404 para quem não é administrador: não revela a existência)
  r.get('/admin', async (ctx) => {
    if (!ctx.user) throw new HttpError(404, 'Página não encontrada.');
    await requireAdmin(ctx);
    const st = ctx.url.searchParams.get('estado') ?? '';
    sendHtml(ctx, 200, adminOrdersPage(ctx, await adminListOrders(st), st));
  });
  r.get('/admin/encomendas/:code', async (ctx) => {
    if (!ctx.user) throw new HttpError(404, 'Página não encontrada.');
    await requireAdmin(ctx);
    const o = await adminGetOrder(ctx.params.code);
    if (!o) throw new HttpError(404, 'Encomenda não encontrada.');
    sendHtml(ctx, 200, adminOrderPage(ctx, o));
  });
  r.get('/admin/produtos', async (ctx) => {
    if (!ctx.user) throw new HttpError(404, 'Página não encontrada.');
    await requireAdmin(ctx);
    const rows = await db.all(`SELECT p.*, c.slug AS category_slug, c.name AS category_name FROM products p JOIN categories c ON c.id = p.category_id ORDER BY p.position`, ) as ProductRow[];
    sendHtml(ctx, 200, adminProductsPage(ctx, rows.map((x) => decorate(x))));
  });
  r.get('/admin/mensagens', async (ctx) => {
    if (!ctx.user) throw new HttpError(404, 'Página não encontrada.');
    await requireAdmin(ctx);
    const msgs = await db.all('SELECT id, name, email, phone, subject, message, created_at FROM contact_messages ORDER BY created_at DESC LIMIT 200', ) as {
      id: string; name: string; email: string; phone: string; subject: string; message: string; created_at: string;
    }[];
    sendHtml(ctx, 200, adminMessagesPage(ctx, msgs));
  });

  // Institucionais
  r.get('/sobre', async (ctx) => sendHtml(ctx, 200, aboutPage(ctx)));
  r.get('/contactos', async (ctx) => sendHtml(ctx, 200, contactPage(ctx)));
  r.get('/perguntas-frequentes', async (ctx) => sendHtml(ctx, 200, faqPage(ctx)));
  r.get('/entregas', async (ctx) => sendHtml(ctx, 200, deliveryPage(ctx)));
  r.get('/devolucoes', async (ctx) => sendHtml(ctx, 200, returnsPage(ctx)));
  r.get('/privacidade', async (ctx) => sendHtml(ctx, 200, privacyPage(ctx)));
  r.get('/termos', async (ctx) => sendHtml(ctx, 200, termsPage(ctx)));

  // SEO
  r.get('/robots.txt', async (ctx) => {
    send(ctx, 200, `User-agent: *\nDisallow: /conta\nDisallow: /admin\nDisallow: /checkout\nDisallow: /carrinho\nDisallow: /encomenda\nDisallow: /api/\nSitemap: ${config.publicBaseUrl}/sitemap.xml\n`, 'text/plain; charset=utf-8', { 'Cache-Control': 'public, max-age=3600' });
  });
  r.get('/sitemap.xml', async (ctx) => {
    const base = config.publicBaseUrl;
    const urls: string[] = ['/', '/loja', '/loja?categoria=difusores', '/sobre', '/contactos', '/perguntas-frequentes', '/entregas', '/devolucoes', '/privacidade', '/termos'];
    const prods = (await listProducts({ perPage: 48 })).items as Product[];
    const xmlEsc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n` +
      urls.map((u) => `<url><loc>${xmlEsc(base + u)}</loc></url>`).join('\n') + '\n' +
      prods.map((p) => `<url><loc>${xmlEsc(`${base}/produto/${p.slug}`)}</loc><image:image><image:loc>${xmlEsc(`${base}/assets/products/catalog/${p.image}.webp`)}</image:loc></image:image></url>`).join('\n') +
      '\n</urlset>\n';
    send(ctx, 200, body, 'application/xml; charset=utf-8', { 'Cache-Control': 'public, max-age=3600' });
  });
  r.get('/site.webmanifest', async (ctx) => {
    send(ctx, 200, JSON.stringify({
      name: 'Xcento Aromas', short_name: 'Xcento', start_url: '/', display: 'standalone', background_color: '#2B060C', theme_color: '#2B060C',
      icons: [{ src: '/assets/icons/icon-512.png', sizes: '512x512', type: 'image/png' }],
    }), 'application/manifest+json', { 'Cache-Control': 'public, max-age=86400' });
  });
}
