// API JSON. Todas as rotas que alteram estado passam por verifyCsrf() em server.ts
// (excepto webhooks, protegidos por assinatura HMAC).
import { randomUUID } from 'node:crypto';
import { getDb, tx } from '../db/index.ts';
import { listProducts, getProductsBySlugs, publicProduct } from '../db/catalog.ts';
import { quote, createOrder, changeStatus, setDeliveryFee, ORDER_STATUSES, MAX_QTY, MAX_LINES, type OrderStatus } from '../db/orders.ts';
import { getProvider } from '../payments/index.ts';
import { config } from '../config.ts';
import { json, readJson, readBody, setCookie, COOKIE, HttpError, type Router, type Ctx, type User } from '../http.ts';
import { hashPassword, verifyPassword, getDummyHash, randomToken, sha256 } from '../security/crypto.ts';
import { createSession, destroySession, destroyAllSessions, requireUser, requireAdmin } from '../security/session.ts';
import { hit, LIMITS } from '../security/ratelimit.ts';
import { validate, PHONE_AO, PASSWORD_FIELD, PROVINCES, normalizePhone, safeNext, type Schema } from '../security/validate.ts';
import { sendMail } from '../mail.ts';
import { guestOrderTokens } from './pages.ts';

function limited(key: string, limit: { max: number; windowMs: number }): void {
  if (!hit(key, limit)) throw new HttpError(429, 'Demasiadas tentativas. Aguarde alguns minutos e tente novamente.');
}

function invalid(errors: Record<string, string>): never {
  throw new HttpError(422, 'Verifique os campos assinalados.', errors);
}

const SLUG = /^[a-z0-9-]{1,60}$/;
const ITEMS_FIELD = { type: 'array', maxItems: MAX_LINES, of: { slug: { type: 'string', max: 60, pattern: SLUG }, qty: { type: 'int', min: 1, max: MAX_QTY } } } as const;

/** Converte "2.500,00" / "2500.5" / "2500" em cêntimos; null se inválido. */
function parseKz(v: unknown): number | null {
  if (typeof v !== 'string') return null;
  let s = v.trim().replace(/\s|kz/gi, '');
  if (!s) return null;
  if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

export function registerApi(r: Router): void {
  // ---------- catálogo ----------
  r.get('/api/products', (ctx) => {
    const q = (ctx.url.searchParams.get('q') ?? '').trim().slice(0, 60);
    const slugs = (ctx.url.searchParams.get('slugs') ?? '').split(',').filter((s) => SLUG.test(s)).slice(0, 50);
    const items = slugs.length ? getProductsBySlugs(slugs) : listProducts({ q, perPage: 8 }).items;
    json(ctx, 200, { items: items.map(publicProduct) });
  });

  r.post('/api/cart/quote', async (ctx) => {
    const v = validate<{ items: { slug: string; qty: number }[]; province: string }>(await readJson(ctx), {
      items: ITEMS_FIELD, province: { type: 'string', max: 40, optional: true },
    });
    if (!v.ok) invalid(v.errors);
    json(ctx, 200, quote(v.data.items, v.data.province || undefined));
  });

  // ---------- encomendas ----------
  r.post('/api/orders', async (ctx) => {
    limited(`order:${ctx.ip}`, LIMITS.order);
    const schema: Schema = {
      items: ITEMS_FIELD,
      name: { type: 'string', min: 3, max: 100 },
      email: { type: 'email' },
      phone: { type: 'string', max: 20, pattern: PHONE_AO },
      province: { type: 'enum', values: PROVINCES },
      municipality: { type: 'string', min: 2, max: 80 },
      neighborhood: { type: 'string', max: 80, optional: true },
      street: { type: 'string', min: 3, max: 160 },
      reference: { type: 'string', max: 160, optional: true },
      lat: { type: 'number', min: -18.1, max: -4.3, optional: true },   // limites geográficos de Angola
      lng: { type: 'number', min: 11.6, max: 24.1, optional: true },
      notes: { type: 'string', max: 500, optional: true, multiline: true },
      paymentMethod: { type: 'string', max: 30, pattern: /^[a-z_]+$/ },
      terms: { type: 'bool' },
      saveAddress: { type: 'bool', optional: true },
      idempotencyKey: { type: 'string', max: 36, pattern: /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/ },
    };
    const v = validate<Record<string, any>>(await readJson(ctx), schema);
    if (!v.ok) invalid(v.errors);
    const d = v.data;
    if (d.terms !== true) invalid({ terms: 'É necessário aceitar os termos.' });
    if (!d.items.length) throw new HttpError(400, 'O carrinho está vazio.');
    const provider = getProvider(d.paymentMethod);
    if (!provider || !provider.enabled()) invalid({ paymentMethod: 'Método de pagamento indisponível.' });

    const phone = normalizePhone(d.phone);
    const created = createOrder({
      items: d.items,
      customer: { name: d.name, email: d.email, phone },
      address: { province: d.province, municipality: d.municipality, neighborhood: d.neighborhood, street: d.street, reference: d.reference },
      location: typeof d.lat === 'number' && typeof d.lng === 'number' ? { lat: d.lat, lng: d.lng } : null,
      notes: d.notes,
      paymentMethod: provider!.id,
      idempotencyKey: d.idempotencyKey,
      userId: ctx.user?.id ?? null,
    });

    if (ctx.user && d.saveAddress === true && !created.reused) {
      const n = (getDb().prepare('SELECT COUNT(*) AS n FROM addresses WHERE user_id = ?').get(ctx.user.id) as { n: number }).n;
      if (n < 5) {
        getDb().prepare('INSERT INTO addresses (id, user_id, label, recipient, phone, province, municipality, neighborhood, street, reference) VALUES (?,?,?,?,?,?,?,?,?,?)')
          .run(randomUUID(), ctx.user.id, '', d.name, phone, d.province, d.municipality, d.neighborhood, d.street, d.reference);
      }
    }
    if (created.guestToken) {
      const tokens = guestOrderTokens(ctx);
      tokens.set(created.code, created.guestToken);
      const value = [...tokens].slice(-5).map(([c, t]) => `${c}.${t}`).join('|');
      setCookie(ctx, COOKIE.guestOrders, value, { maxAge: 90 * 24 * 3600 });
    }
    json(ctx, created.reused ? 200 : 201, { code: created.code, url: `/encomenda/${created.code}?nova=1` });
  });

  // Webhook de pagamento: assinatura verificada sobre os bytes crus, idempotente.
  r.post('/api/payments/webhook/:provider', async (ctx) => {
    const provider = getProvider(ctx.params.provider);
    if (!provider?.verifyWebhook || !provider.enabled()) throw new HttpError(404, 'Não encontrado.');
    const raw = await readBody(ctx.req, 32 * 1024);
    const ev = provider.verifyWebhook(raw, ctx.req.headers);
    if (!ev) throw new HttpError(401, 'Assinatura inválida.');
    const processed = tx(() => {
      const ins = getDb().prepare('INSERT OR IGNORE INTO payment_events (provider, event_id) VALUES (?, ?)').run(provider.id, ev.eventId);
      if (ins.changes === 0) return false; // já processado
      const o = getDb().prepare('SELECT id, status, total_cents FROM orders WHERE code = ? AND payment_method = ?').get(ev.orderCode, provider.id) as
        | { id: string; status: string; total_cents: number } | undefined;
      if (!o) return true;
      getDb().prepare('UPDATE payment_events SET order_id = ? WHERE provider = ? AND event_id = ?').run(o.id, provider.id, ev.eventId);
      return o;
    });
    if (processed && typeof processed === 'object' && ev.status === 'pago' && processed.status === 'aguarda_pagamento') {
      if (ev.amountCents !== processed.total_cents) {
        console.warn(`[pagamentos] valor divergente na encomenda ${ev.orderCode}; não confirmada automaticamente.`);
      } else {
        changeStatus(ev.orderCode, 'pago', `webhook:${provider.id}`, 'Pagamento confirmado pelo fornecedor');
      }
    }
    json(ctx, 200, { ok: true });
  });

  // ---------- autenticação ----------
  r.post('/api/auth/register', async (ctx) => {
    limited(`register:${ctx.ip}`, LIMITS.register);
    const v = validate<{ name: string; email: string; phone: string; password: string; terms: boolean; next: string }>(await readJson(ctx), {
      name: { type: 'string', min: 2, max: 100 }, email: { type: 'email' },
      phone: { type: 'string', max: 20, pattern: PHONE_AO, optional: true },
      password: PASSWORD_FIELD, terms: { type: 'bool' }, next: { type: 'string', max: 200, optional: true },
    });
    if (!v.ok) invalid(v.errors);
    if (!v.data.terms) invalid({ terms: 'É necessário aceitar os termos.' });
    const hash = await hashPassword(v.data.password);
    const id = randomUUID();
    const phone = v.data.phone ? normalizePhone(v.data.phone) : '';
    const r = getDb().prepare('INSERT OR IGNORE INTO users (id, email, password_hash, name, phone) VALUES (?,?,?,?,?)').run(id, v.data.email, hash, v.data.name, phone);
    if (r.changes === 0) {
      // Conta já existe: o titular recebe um aviso (no máximo 3 por hora, para o e-mail não servir de arma);
      // quem fez o pedido não fica a saber.
      if (hit(`register-notice:${v.data.email}`, LIMITS.resetAccount)) await sendMail({ to: v.data.email, subject: 'Tentativa de registo na Xcento Aromas', text: 'Alguém tentou criar uma conta com este e-mail. Se foi você, use "Esqueceu-se da palavra-passe?" para recuperar o acesso.' });
    } else {
      await sendMail({ to: v.data.email, subject: 'A sua conta Xcento Aromas', text: 'A sua conta foi criada. Já pode entrar com o seu e-mail e palavra-passe.' });
    }
    // Resposta idêntica nos dois casos (impede a enumeração de contas). A entrada é feita a seguir com a palavra-passe.
    const next = safeNext(v.data.next);
    json(ctx, 200, { ok: true, message: 'Pedido recebido. Entre com o seu e-mail e a palavra-passe que escolheu.', next: `/conta/entrar${next !== '/conta' ? `?next=${encodeURIComponent(next)}` : ''}` });
  });

  r.post('/api/auth/login', async (ctx) => {
    limited(`login:${ctx.ip}`, LIMITS.login);
    const v = validate<{ email: string; password: string; next: string }>(await readJson(ctx), {
      email: { type: 'email' }, password: { type: 'string', max: 128 }, next: { type: 'string', max: 200, optional: true },
    });
    if (!v.ok) throw new HttpError(401, 'E-mail ou palavra-passe incorrectos.');
    limited(`login-acc:${v.data.email}`, LIMITS.loginAccount);
    const row = getDb().prepare('SELECT id, email, name, phone, role, password_hash FROM users WHERE email = ?').get(v.data.email) as
      | (User & { password_hash: string }) | undefined;
    // Verificação contra um hash fictício quando a conta não existe: o tempo de resposta é o mesmo.
    const ok = await verifyPassword(v.data.password, row?.password_hash ?? await getDummyHash());
    if (!row || !ok) throw new HttpError(401, 'E-mail ou palavra-passe incorrectos.');
    createSession(ctx, { id: row.id, email: row.email, name: row.name, phone: row.phone, role: row.role });
    json(ctx, 200, { ok: true, next: safeNext(v.data.next) });
  });

  r.post('/api/auth/logout', (ctx) => {
    destroySession(ctx);
    json(ctx, 200, { ok: true, next: '/' });
  });

  r.post('/api/auth/forgot', async (ctx) => {
    const v = validate<{ email: string }>(await readJson(ctx), { email: { type: 'email' } });
    if (!v.ok) invalid(v.errors);
    limited(`reset:${ctx.ip}`, LIMITS.reset);
    const generic = { ok: true, message: 'Se existir uma conta com este e-mail, enviámos uma ligação para redefinir a palavra-passe.' };
    if (!hit(`reset-acc:${v.data.email}`, LIMITS.resetAccount)) return json(ctx, 200, generic);
    const user = getDb().prepare('SELECT id FROM users WHERE email = ?').get(v.data.email) as { id: string } | undefined;
    if (user) {
      const token = randomToken();
      tx(() => {
        // Um novo pedido invalida os anteriores.
        getDb().prepare('DELETE FROM password_resets WHERE user_id = ?').run(user.id);
        getDb().prepare('INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?,?,?)').run(sha256(token), user.id, Date.now() + 30 * 60_000);
      });
      await sendMail({ to: v.data.email, subject: 'Redefinir a palavra-passe da Xcento Aromas', text: `Para escolher uma nova palavra-passe, abra esta ligação (válida durante 30 minutos):\n${config.publicBaseUrl}/conta/redefinir?token=${token}\n\nSe não pediu esta alteração, ignore este e-mail.` });
    } else {
      await getDummyHash();
    }
    json(ctx, 200, generic);
  });

  r.post('/api/auth/reset', async (ctx) => {
    limited(`reset:${ctx.ip}`, LIMITS.reset);
    const v = validate<{ token: string; password: string }>(await readJson(ctx), {
      token: { type: 'string', max: 43, pattern: /^[A-Za-z0-9_-]{43}$/ }, password: PASSWORD_FIELD,
    });
    if (!v.ok) invalid(v.errors);
    const hash = await hashPassword(v.data.password);
    const ok = tx(() => {
      // Uso único e atómico: só a primeira utilização válida marca used_at.
      const row = getDb().prepare('SELECT user_id FROM password_resets WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?').get(sha256(v.data.token), Date.now()) as { user_id: string } | undefined;
      if (!row) return null;
      const upd = getDb().prepare('UPDATE password_resets SET used_at = ? WHERE token_hash = ? AND used_at IS NULL').run(Date.now(), sha256(v.data.token));
      if (upd.changes !== 1) return null;
      getDb().prepare("UPDATE users SET password_hash = ?, password_changed_at = datetime('now') WHERE id = ?").run(hash, row.user_id);
      getDb().prepare('DELETE FROM password_resets WHERE user_id = ?').run(row.user_id);
      return row.user_id;
    });
    if (!ok) throw new HttpError(400, 'A ligação é inválida ou expirou. Peça uma nova.');
    destroyAllSessions(ok);
    json(ctx, 200, { ok: true, message: 'Palavra-passe alterada. Já pode entrar.', next: '/conta/entrar' });
  });

  // ---------- conta ----------
  r.put('/api/account/profile', async (ctx) => {
    const u = requireUser(ctx);
    const v = validate<{ name: string; phone: string }>(await readJson(ctx), {
      name: { type: 'string', min: 2, max: 100 }, phone: { type: 'string', max: 20, pattern: PHONE_AO, optional: true },
    });
    if (!v.ok) invalid(v.errors);
    getDb().prepare('UPDATE users SET name = ?, phone = ? WHERE id = ?').run(v.data.name, v.data.phone ? normalizePhone(v.data.phone) : '', u.id);
    json(ctx, 200, { ok: true, message: 'Perfil actualizado.' });
  });

  r.put('/api/account/password', async (ctx) => {
    const u = requireUser(ctx);
    limited(`pwchange:${u.id}`, LIMITS.loginAccount);
    const v = validate<{ current: string; password: string }>(await readJson(ctx), { current: { type: 'string', max: 128 }, password: PASSWORD_FIELD });
    if (!v.ok) invalid(v.errors);
    const row = getDb().prepare('SELECT password_hash FROM users WHERE id = ?').get(u.id) as { password_hash: string };
    if (!(await verifyPassword(v.data.current, row.password_hash))) invalid({ current: 'Palavra-passe incorrecta.' });
    getDb().prepare("UPDATE users SET password_hash = ?, password_changed_at = datetime('now') WHERE id = ?").run(await hashPassword(v.data.password), u.id);
    destroyAllSessions(u.id);
    destroySession(ctx);
    json(ctx, 200, { ok: true, message: 'Palavra-passe alterada. Entre novamente.', next: '/conta/entrar' });
  });

  r.post('/api/account/addresses', async (ctx) => {
    const u = requireUser(ctx);
    const v = validate<Record<string, string>>(await readJson(ctx), {
      label: { type: 'string', max: 40, optional: true }, recipient: { type: 'string', min: 2, max: 100 },
      phone: { type: 'string', max: 20, pattern: PHONE_AO }, province: { type: 'enum', values: PROVINCES },
      municipality: { type: 'string', min: 2, max: 80 }, neighborhood: { type: 'string', max: 80, optional: true },
      street: { type: 'string', min: 3, max: 160 }, reference: { type: 'string', max: 160, optional: true },
    });
    if (!v.ok) invalid(v.errors);
    const d = v.data;
    const added = tx(() => {
      const n = (getDb().prepare('SELECT COUNT(*) AS n FROM addresses WHERE user_id = ?').get(u.id) as { n: number }).n;
      if (n >= 5) return false;
      getDb().prepare('INSERT INTO addresses (id, user_id, label, recipient, phone, province, municipality, neighborhood, street, reference) VALUES (?,?,?,?,?,?,?,?,?,?)')
        .run(randomUUID(), u.id, d.label, d.recipient, normalizePhone(d.phone), d.province, d.municipality, d.neighborhood, d.street, d.reference);
      return true;
    });
    if (!added) throw new HttpError(409, 'Pode guardar até 5 moradas.');
    json(ctx, 201, { ok: true, message: 'Morada guardada.' });
  });

  r.del('/api/account/addresses/:id', (ctx) => {
    const u = requireUser(ctx);
    // A posse é verificada na própria instrução; morada de outro cliente → 404.
    const res = getDb().prepare('DELETE FROM addresses WHERE id = ? AND user_id = ?').run(ctx.params.id, u.id);
    if (res.changes !== 1) throw new HttpError(404, 'Morada não encontrada.');
    json(ctx, 200, { ok: true });
  });

  // ---------- favoritos ----------
  r.get('/api/favorites', (ctx) => {
    if (!ctx.user) return json(ctx, 200, { items: null });
    const rows = getDb().prepare('SELECT p.slug FROM favorites f JOIN products p ON p.id = f.product_id WHERE f.user_id = ? ORDER BY f.created_at').all(ctx.user.id) as { slug: string }[];
    json(ctx, 200, { items: rows.map((r) => r.slug) });
  });
  r.put('/api/favorites/:slug', (ctx) => {
    const u = requireUser(ctx);
    const [p] = SLUG.test(ctx.params.slug) ? getProductsBySlugs([ctx.params.slug]) : [];
    if (!p) throw new HttpError(404, 'Produto não encontrado.');
    getDb().prepare('INSERT OR IGNORE INTO favorites (user_id, product_id) VALUES (?, ?)').run(u.id, p.id);
    json(ctx, 200, { ok: true });
  });
  r.del('/api/favorites/:slug', (ctx) => {
    const u = requireUser(ctx);
    getDb().prepare('DELETE FROM favorites WHERE user_id = ? AND product_id = (SELECT id FROM products WHERE slug = ?)').run(u.id, ctx.params.slug);
    json(ctx, 200, { ok: true });
  });
  r.post('/api/favorites/merge', async (ctx) => {
    const u = requireUser(ctx);
    const v = validate<{ slugs: { slug: string }[] }>(await readJson(ctx), { slugs: { type: 'array', maxItems: 50, of: { slug: { type: 'string', max: 60, pattern: SLUG } } } });
    if (!v.ok) invalid(v.errors);
    const prods = getProductsBySlugs(v.data.slugs.map((s) => s.slug));
    const ins = getDb().prepare('INSERT OR IGNORE INTO favorites (user_id, product_id) VALUES (?, ?)');
    for (const p of prods) ins.run(u.id, p.id);
    json(ctx, 200, { ok: true });
  });

  // ---------- newsletter e contacto ----------
  r.post('/api/newsletter', async (ctx) => {
    limited(`form:${ctx.ip}`, LIMITS.form);
    const v = validate<{ email: string; consent: boolean }>(await readJson(ctx), { email: { type: 'email' }, consent: { type: 'bool' } });
    if (!v.ok) invalid(v.errors);
    if (!v.data.consent) invalid({ consent: 'Confirme que aceita receber e-mails.' });
    getDb().prepare('INSERT OR IGNORE INTO newsletter (email) VALUES (?)').run(v.data.email);
    // Resposta idêntica quer o e-mail já exista quer não.
    json(ctx, 200, { ok: true, message: 'Obrigado. O seu e-mail ficou registado para as novidades da Xcento.' });
  });

  r.post('/api/contact', async (ctx) => {
    limited(`form:${ctx.ip}`, LIMITS.form);
    const body = await readJson(ctx) as Record<string, unknown>;
    // Armadilha para robôs: campo invisível preenchido → resposta de sucesso sem gravar.
    if (typeof body?.website === 'string' && body.website) return json(ctx, 200, { ok: true, message: 'Mensagem enviada.' });
    const v = validate<Record<string, string>>(body, {
      name: { type: 'string', min: 2, max: 100 }, email: { type: 'email' },
      phone: { type: 'string', max: 20, pattern: PHONE_AO, optional: true },
      subject: { type: 'enum', values: ['Dúvida sobre um aroma', 'Encomenda', 'Entrega', 'Empresas e eventos', 'Outro'] },
      message: { type: 'string', min: 10, max: 2000, multiline: true },
    });
    if (!v.ok) invalid(v.errors);
    const d = v.data;
    getDb().prepare('INSERT INTO contact_messages (id, name, email, phone, subject, message) VALUES (?,?,?,?,?,?)')
      .run(randomUUID(), d.name, d.email, d.phone ? normalizePhone(d.phone) : '', d.subject, d.message);
    json(ctx, 201, { ok: true, message: 'Mensagem enviada. A equipa Xcento responde em breve.' });
  });

  // ---------- administração ----------
  r.post('/api/admin/orders/:code/status', async (ctx) => {
    const admin = requireAdmin(ctx);
    const v = validate<{ status: OrderStatus; note: string }>(await readJson(ctx), {
      status: { type: 'enum', values: ORDER_STATUSES }, note: { type: 'string', max: 300, optional: true },
    });
    if (!v.ok) invalid(v.errors);
    changeStatus(ctx.params.code, v.data.status, `admin:${admin.email}`, v.data.note);
    json(ctx, 200, { ok: true, message: 'Estado actualizado.' });
  });

  r.post('/api/admin/orders/:code/delivery', async (ctx) => {
    const admin = requireAdmin(ctx);
    const body = await readJson(ctx) as Record<string, unknown>;
    const cents = parseKz(body?.amount);
    if (cents === null || cents > 100_000_000) invalid({ amount: 'Indique um valor válido.' });
    setDeliveryFee(ctx.params.code, cents!, `admin:${admin.email}`);
    json(ctx, 200, { ok: true, message: 'Custo de entrega definido.' });
  });

  r.put('/api/admin/products/:id', async (ctx) => {
    requireAdmin(ctx);
    const body = await readJson(ctx) as Record<string, unknown>;
    const price = parseKz(body?.price);
    const promo = body?.promo === '' || body?.promo === undefined ? null : parseKz(body.promo);
    const stockRaw = typeof body?.stock === 'string' ? body.stock.trim() : '';
    const stock = stockRaw === '' ? null : /^\d{1,6}$/.test(stockRaw) ? Number(stockRaw) : NaN;
    const errors: Record<string, string> = {};
    if (price === null) errors.price = 'Preço inválido.';
    if (body?.promo && promo === null) errors.promo = 'Preço promocional inválido.';
    if (promo !== null && price !== null && promo >= price) errors.promo = 'Tem de ser inferior ao preço.';
    if (Number.isNaN(stock)) errors.stock = 'Stock inválido.';
    if (Object.keys(errors).length) invalid(errors);
    const active = body?.active === true || body?.active === '1' ? 1 : 0;
    const res = getDb().prepare("UPDATE products SET price_cents = ?, promo_price_cents = ?, stock = ?, active = ?, updated_at = datetime('now') WHERE id = ?")
      .run(price, promo, stock, active, ctx.params.id);
    if (res.changes !== 1) throw new HttpError(404, 'Produto não encontrado.');
    json(ctx, 200, { ok: true, message: 'Produto guardado.' });
  });
}

export function apiError(ctx: Ctx, e: HttpError): void {
  json(ctx, e.status, { error: e.publicMessage, ...(e.details ? { fields: e.details } : {}) });
}
