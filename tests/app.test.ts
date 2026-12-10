// Testes funcionais e de segurança contra a aplicação real (HTTP), com base de dados temporária.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { startApp, Client, rawGet, lastMail, cleanupMail, uuid, WEBHOOK_SECRET } from './helpers.ts';

let app: Awaited<ReturnType<typeof startApp>>;
let db: typeof import('../src/db/index.ts');
let limits: typeof import('../src/security/ratelimit.ts');
const TAG = `t${Date.now()}`;
const email = (n: string) => `${n}.${TAG}@exemplo.ao`;
const PASS = 'uma-frase-longa-de-teste-42';

const orderBody = (items: unknown, extra: Record<string, unknown> = {}) => ({
  items, name: 'Cliente Teste', email: email('cliente'), phone: '923 456 789', province: 'Luanda', municipality: 'Talatona',
  neighborhood: '', street: 'Rua de Teste, casa 1', reference: '', notes: '', paymentMethod: 'transferencia', terms: true,
  idempotencyKey: uuid(), ...extra,
});

before(async () => {
  app = await startApp();
  db = await import('../src/db/index.ts');
  limits = await import('../src/security/ratelimit.ts');
});
// Todos os pedidos dos testes vêm do mesmo IP: cada teste começa com os limites a zero.
beforeEach(() => limits?.resetLimits());
after(async () => { cleanupMail(app.root, TAG); await app.close(); });

async function registerAndLogin(name: string): Promise<Client> {
  const c = new Client(app.base);
  const r = await c.post('/api/auth/register', { name: 'Pessoa Teste', email: email(name), phone: '', password: PASS, terms: true });
  assert.equal(r.status, 200);
  const l = await c.post('/api/auth/login', { email: email(name), password: PASS });
  assert.equal(l.status, 200, JSON.stringify(l.data));
  return c;
}

// ---------- cabeçalhos e ficheiros ----------
test('cabeçalhos de segurança e CSP com nonce, sem unsafe-inline', async () => {
  const c = new Client(app.base);
  const res = await c.get('/');
  assert.equal(res.status, 200);
  const csp = res.headers.get('content-security-policy') ?? '';
  assert.match(csp, /script-src 'self' 'nonce-[A-Za-z0-9+/=]+'/);
  assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.ok(res.headers.get('referrer-policy'));
  const body = await res.text();
  const nonce = /nonce-([A-Za-z0-9+/=]+)/.exec(csp)![1];
  // todos os <script> inline têm o nonce do pedido
  for (const m of body.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>/g)) assert.ok(m[1].includes(`nonce="${nonce}"`), m[0]);
  assert.doesNotMatch(body, /\sstyle="/, 'sem atributos style (bloqueados pela CSP)');
  assert.match(res.headers.get('set-cookie') ?? '', /HttpOnly/);
});

test('ficheiros estáticos: traversal recusado, tipos permitidos e Range', async () => {
  for (const p of ['/../server.ts', '/%2e%2e/server.ts', '/assets/..%2f..%2fserver.ts', '/css/..\\..\\server.ts', '/.env', '/%00.css']) {
    const s = await rawGet(app.port, p);
    assert.ok(s === 404 || s === 400, `${p} -> ${s}`);
  }
  const r = await fetch(app.base + '/assets/videos/hero-scrub.mp4', { headers: { range: 'bytes=0-99' } });
  assert.equal(r.status, 206);
  assert.equal((await r.arrayBuffer()).byteLength, 100);
});

test('métodos não permitidos e rotas inexistentes', async () => {
  assert.equal((await fetch(app.base + '/loja', { method: 'PATCH' })).status, 405);
  assert.equal((await fetch(app.base + '/nada-aqui')).status, 404);
  const c = new Client(app.base);
  assert.equal((await c.send('DELETE', '/api/products')).status, 405);
});

// ---------- CSRF ----------
test('CSRF: token em falta, token errado, Origin estranha e pedido entre sites são recusados', async () => {
  const c = new Client(app.base);
  await c.get('/');
  const body = { email: email('news'), consent: true };
  assert.equal((await c.post('/api/newsletter', body, {}, { csrf: false })).status, 403, 'sem token');
  assert.equal((await c.post('/api/newsletter', body, { 'x-csrf-token': 'x'.repeat(43) }, { csrf: false })).status, 403, 'token errado');
  assert.equal((await c.post('/api/newsletter', body, { origin: 'https://atacante.example' })).status, 403, 'origin');
  assert.equal((await c.post('/api/newsletter', body, { 'sec-fetch-site': 'cross-site' })).status, 403, 'cross-site');
  // também no login (pré-autenticação)
  assert.equal((await c.post('/api/auth/login', { email: email('x'), password: PASS }, {}, { csrf: false })).status, 403);
  assert.equal((await c.post('/api/newsletter', body)).status, 200, 'pedido legítimo');
});

// ---------- catálogo ----------
test('catálogo: pesquisa e ordenação resistentes a injecção', async () => {
  const c = new Client(app.base);
  const evil = await c.get(`/api/products?q=${encodeURIComponent("' OR 1=1 --")}`);
  assert.equal(evil.status, 200);
  assert.equal((await evil.json()).items.length, 0);
  const pct = await (await c.get('/api/products?q=%25')).json();
  assert.equal(pct.items.length, 0, '% é literal');
  const orkid = await (await c.get('/api/products?q=orkid')).json();
  assert.deepEqual(orkid.items.map((p: { slug: string }) => p.slug), ['black-orkid']);
  for (const o of ["preco-asc;DROP TABLE products", 'name', 'preco-desc']) assert.equal((await c.get(`/loja?ordem=${encodeURIComponent(o)}`)).status, 200);
  const page = await (await c.get('/loja?ordem=preco-asc')).text();
  const order = ['Cristal Love', 'Black Orkid', 'Red Hipnoz', 'Black Bonsoir'].map((n) => page.indexOf(`>${n}</a>`));
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'ordem crescente de preço');
  // a API pública não expõe campos internos
  const p = orkid.items[0];
  for (const k of ['stock', 'active', 'position', 'created_at', 'promo_starts_at']) assert.ok(!(k in p), k);
});

test('preços vêm sempre do servidor e as quantidades são limitadas', async () => {
  const c = new Client(app.base);
  const q = await c.post('/api/cart/quote', { items: [{ slug: 'black-orkid', qty: 2, price: 1 }, { slug: 'nao-existe', qty: 1 }] });
  assert.equal(q.status, 200);
  assert.equal(q.data.subtotalCents, 2 * 1602860);
  assert.equal(q.data.lines.length, 1);
  assert.ok(q.data.problems.length >= 1);
  assert.equal((await c.post('/api/cart/quote', { items: [{ slug: 'black-orkid', qty: 11 }] })).status, 422);
  assert.equal((await c.post('/api/cart/quote', { items: [{ slug: 'black-orkid', qty: -1 }] })).status, 422);
  assert.equal((await c.post('/api/cart/quote', { items: [{ slug: '../x', qty: 1 }] })).status, 422);
});

// ---------- encomendas ----------
test('encomenda de visitante: criação, idempotência e acesso apenas do próprio navegador', async () => {
  const c = new Client(app.base);
  const body = orderBody([{ slug: 'cristal-love', qty: 1 }], { totalCents: 1, status: 'pago', userId: 'x' });
  const a = await c.post('/api/orders', body);
  assert.equal(a.status, 201, JSON.stringify(a.data));
  const b = await c.post('/api/orders', body);
  assert.equal(b.status, 200);
  assert.equal(b.data.code, a.data.code, 'o mesmo pedido não cria duas encomendas');
  const row = db.getDb().prepare('SELECT status, total_cents, user_id FROM orders WHERE code = ?').get(a.data.code) as { status: string; total_cents: number; user_id: string | null };
  assert.equal(row.status, 'aguarda_pagamento', 'campos extra ignorados');
  assert.equal(row.total_cents, 1284000);
  assert.equal(row.user_id, null);
  assert.equal((await c.get(`/encomenda/${a.data.code}`)).status, 200);
  const stranger = new Client(app.base);
  assert.equal((await stranger.get(`/encomenda/${a.data.code}`)).status, 404);
  assert.equal((await stranger.get('/encomenda/XC-AAAAAAAA')).status, 404);
});

test('encomenda: validação no servidor (telefone, província, termos, método de pagamento, localização)', async () => {
  const c = new Client(app.base);
  const items = [{ slug: 'black-orkid', qty: 1 }];
  const cases: [Record<string, unknown>, string][] = [
    [{ phone: '12345' }, 'phone'], [{ province: 'Atlântida' }, 'province'], [{ terms: false }, 'terms'],
    [{ paymentMethod: 'cartao' }, 'paymentMethod'], [{ lat: 38.7, lng: -9.1 }, 'lat'], [{ idempotencyKey: 'abc' }, 'idempotencyKey'],
    [{ name: '<script>alert(1)</script>'.repeat(10) }, 'name'],
  ];
  for (const [extra, field] of cases) {
    const r = await c.post('/api/orders', orderBody(items, extra));
    assert.equal(r.status, 422, `${field}: ${JSON.stringify(r.data)}`);
    assert.ok(r.data.fields?.[field], `${field} assinalado`);
  }
});

test('stock: actualização atómica e recusa acima do disponível', async () => {
  db.getDb().prepare("UPDATE products SET stock = 1 WHERE slug = 'red-hipnoz'").run();
  const c = new Client(app.base);
  assert.equal((await c.post('/api/orders', orderBody([{ slug: 'red-hipnoz', qty: 2 }]))).status, 409);
  assert.equal((await c.post('/api/orders', orderBody([{ slug: 'red-hipnoz', qty: 1 }]))).status, 201);
  assert.equal((await c.post('/api/orders', orderBody([{ slug: 'red-hipnoz', qty: 1 }]))).status, 409);
  const page = await (await c.get('/produto/red-hipnoz')).text();
  assert.match(page, /Esgotado/);
  db.getDb().prepare("UPDATE products SET stock = NULL WHERE slug = 'red-hipnoz'").run();
});

// ---------- autenticação ----------
test('registo e login não revelam se a conta existe', async () => {
  const c = new Client(app.base);
  const r1 = await c.post('/api/auth/register', { name: 'Pessoa Um', email: email('enum'), phone: '', password: PASS, terms: true });
  const r2 = await c.post('/api/auth/register', { name: 'Outra Pessoa', email: email('enum'), phone: '', password: PASS + 'x', terms: true });
  assert.equal(r1.status, r2.status);
  assert.deepEqual(r1.data, r2.data);
  const wrong = await c.post('/api/auth/login', { email: email('enum'), password: 'palavra-errada-123' });
  const none = await c.post('/api/auth/login', { email: email('ninguem'), password: 'palavra-errada-123' });
  assert.equal(wrong.status, 401);
  assert.deepEqual(wrong.data, none.data);
  assert.equal((await c.post('/api/auth/register', { name: 'Curta', email: email('curta'), password: 'curta', terms: true })).status, 422);
});

test('login cria uma sessão nova (sem fixação) e o logout termina-a', async () => {
  const c = new Client(app.base);
  c.jar.set('xc_sid', 'sessao-imposta-pelo-atacante');
  await c.post('/api/auth/register', { name: 'Pessoa Fix', email: email('fix'), phone: '', password: PASS, terms: true });
  const l = await c.post('/api/auth/login', { email: email('fix'), password: PASS, next: 'https://atacante.example/' });
  assert.equal(l.status, 200);
  assert.equal(l.data.next, '/conta', 'redireccionamento externo recusado');
  const sid = c.jar.get('xc_sid')!;
  assert.notEqual(sid, 'sessao-imposta-pelo-atacante');
  assert.match(l.res.headers.get('set-cookie') ?? '', /xc_sid=[^;]+;[^,]*HttpOnly[^,]*SameSite=Lax|xc_sid=[^;]+;[^,]*SameSite=Lax[^,]*HttpOnly/);
  assert.equal((await c.get('/conta')).status, 200);
  await c.post('/api/auth/logout', {});
  assert.equal((await c.get('/conta')).status, 303);
  // o identificador antigo deixou de valer
  const replay = new Client(app.base); replay.jar.set('xc_sid', sid);
  assert.equal((await replay.get('/conta')).status, 303);
});

test('autorização: um cliente nunca vê nem altera dados de outro (404)', async () => {
  const a = await registerAndLogin('dono');
  const b = await registerAndLogin('intruso');
  assert.equal((await a.post('/api/account/addresses', { label: 'Casa', recipient: 'Pessoa A', phone: '923456789', province: 'Luanda', municipality: 'Belas', neighborhood: '', street: 'Rua A, 1', reference: '' })).status, 201);
  const addr = db.getDb().prepare('SELECT a.id FROM addresses a JOIN users u ON u.id = a.user_id WHERE u.email = ?').get(email('dono')) as { id: string };
  assert.equal((await b.send('DELETE', `/api/account/addresses/${addr.id}`)).status, 404);
  assert.ok(db.getDb().prepare('SELECT 1 FROM addresses WHERE id = ?').get(addr.id), 'morada intacta');
  const o = await a.post('/api/orders', orderBody([{ slug: 'black-bonsoir', qty: 1 }]));
  assert.equal(o.status, 201);
  assert.equal((await a.get(`/conta/encomendas/${o.data.code}`)).status, 200);
  assert.equal((await b.get(`/conta/encomendas/${o.data.code}`)).status, 404);
  assert.equal((await b.get(`/encomenda/${o.data.code}`)).status, 404);
  // a mesma chave de idempotência noutra conta não devolve a encomenda alheia
  const body = orderBody([{ slug: 'black-bonsoir', qty: 1 }]);
  await a.post('/api/orders', body);
  assert.equal((await b.post('/api/orders', body)).status, 409);
  // sem sessão: 401 na API e redirecção nas páginas
  const anon = new Client(app.base);
  assert.equal((await anon.send('PUT', '/api/account/profile', { name: 'X', phone: '' })).status, 401);
  assert.equal((await anon.get('/conta/moradas')).status, 303);
});

test('área de administração: invisível para clientes; estados com transições válidas', async () => {
  const cust = await registerAndLogin('cliente-admin');
  assert.equal((await cust.get('/admin')).status, 404);
  const o = await cust.post('/api/orders', orderBody([{ slug: 'black-orkid', qty: 1 }]));
  assert.equal((await cust.post(`/api/admin/orders/${o.data.code}/status`, { status: 'pago' })).status, 404);
  const admin = await registerAndLogin('gestao');
  db.getDb().prepare("UPDATE users SET role = 'admin' WHERE email = ?").run(email('gestao'));
  assert.equal((await admin.get('/admin')).status, 200);
  assert.equal((await admin.post(`/api/admin/orders/${o.data.code}/status`, { status: 'entregue' })).status, 409, 'salto de estado recusado');
  assert.equal((await admin.post(`/api/admin/orders/${o.data.code}/delivery`, { amount: '2.500,00' })).status, 200);
  const row = db.getDb().prepare('SELECT delivery_cents, total_cents FROM orders WHERE code = ?').get(o.data.code) as { delivery_cents: number; total_cents: number };
  assert.equal(row.delivery_cents, 250000);
  assert.equal(row.total_cents, 1602860 + 250000);
  assert.equal((await admin.post(`/api/admin/orders/${o.data.code}/status`, { status: 'pago' })).status, 200);
  assert.equal((await admin.post(`/api/admin/orders/${o.data.code}/delivery`, { amount: '1' })).status, 409, 'entrega fixa depois do pagamento');
  // despromovido: perde o acesso de imediato (papel relido da base de dados)
  db.getDb().prepare("UPDATE users SET role = 'customer' WHERE email = ?").run(email('gestao'));
  assert.equal((await admin.get('/admin')).status, 404);
});

test('recuperação de palavra-passe: resposta genérica, token de uso único, sessões terminadas', async () => {
  const c = await registerAndLogin('recupera');
  const anon = new Client(app.base);
  const r1 = await anon.post('/api/auth/forgot', { email: email('recupera') });
  const r2 = await anon.post('/api/auth/forgot', { email: email('nao-existe') });
  assert.deepEqual(r1.data, r2.data);
  const mail = lastMail(app.root, email('recupera'));
  assert.ok(mail, 'mensagem escrita no correio de desenvolvimento');
  const token = /token=([A-Za-z0-9_-]{43})/.exec(mail!)![1];
  const NEW = 'outra-frase-longa-de-teste-77';
  assert.equal((await anon.post('/api/auth/reset', { token, password: NEW })).status, 200);
  assert.equal((await anon.post('/api/auth/reset', { token, password: 'mais-uma-frase-longa-9' })).status, 400, 'token já usado');
  assert.equal((await c.get('/conta')).status, 303, 'sessão antiga terminada');
  assert.equal((await anon.post('/api/auth/login', { email: email('recupera'), password: PASS })).status, 401);
  assert.equal((await anon.post('/api/auth/login', { email: email('recupera'), password: NEW })).status, 200);
});

test('limite de tentativas de login por conta', async () => {
  limits.resetLimits();
  const c = new Client(app.base);
  const statuses: number[] = [];
  for (let i = 0; i < 7; i++) statuses.push((await c.post('/api/auth/login', { email: email('forca-bruta'), password: `tentativa-errada-${i}` })).status);
  assert.ok(statuses.includes(429), statuses.join(','));
  limits.resetLimits();
});

// ---------- pagamentos ----------
function signed(body: unknown, opts: { ts?: number; secret?: string } = {}) {
  const raw = JSON.stringify(body);
  const ts = String(opts.ts ?? Math.floor(Date.now() / 1000));
  const sig = createHmac('sha256', opts.secret ?? WEBHOOK_SECRET).update(`${ts}.${raw}`).digest('hex');
  return { raw, headers: { 'content-type': 'application/json', 'x-timestamp': ts, 'x-signature': sig } };
}

test('webhook de pagamento: assinatura, anti-replay, idempotência e valor', async () => {
  const c = new Client(app.base);
  const o = await c.post('/api/orders', orderBody([{ slug: 'cristal-love', qty: 1 }], { paymentMethod: 'multicaixa' }));
  assert.equal(o.status, 201, JSON.stringify(o.data));
  const url = app.base + '/api/payments/webhook/multicaixa';
  const send = (s: ReturnType<typeof signed>) => fetch(url, { method: 'POST', headers: s.headers, body: s.raw });
  const status = () => (db.getDb().prepare('SELECT status FROM orders WHERE code = ?').get(o.data.code) as { status: string }).status;

  assert.equal((await send(signed({ id: 'ev-1', reference: o.data.code, amount: 1284000, status: 'paid' }, { secret: 'outro-segredo' }))).status, 401);
  assert.equal((await send(signed({ id: 'ev-2', reference: o.data.code, amount: 1284000, status: 'paid' }, { ts: Math.floor(Date.now() / 1000) - 900 }))).status, 401, 'carimbo antigo');
  const tampered = signed({ id: 'ev-3', reference: o.data.code, amount: 1, status: 'paid' });
  assert.equal((await fetch(url, { method: 'POST', headers: tampered.headers, body: tampered.raw.replace('"amount":1', '"amount":1284000') })).status, 401, 'corpo alterado');
  assert.equal(status(), 'aguarda_pagamento');

  assert.equal((await send(signed({ id: 'ev-4', reference: o.data.code, amount: 999, status: 'paid' }))).status, 200);
  assert.equal(status(), 'aguarda_pagamento', 'valor divergente não confirma');
  const good = signed({ id: 'ev-5', reference: o.data.code, amount: 1284000, status: 'paid' });
  assert.equal((await send(good)).status, 200);
  assert.equal(status(), 'pago');
  assert.equal((await send(good)).status, 200, 'repetição aceite sem efeito');
  const events = db.getDb().prepare("SELECT COUNT(*) AS n FROM order_events oe JOIN orders o ON o.id = oe.order_id WHERE o.code = ? AND oe.status = 'pago'").get(o.data.code) as { n: number };
  assert.equal(events.n, 1);
  assert.equal((await fetch(app.base + '/api/payments/webhook/transferencia', { method: 'POST', body: '{}' })).status, 404);
});

// ---------- formulários públicos ----------
test('contacto: honeypot, campos permitidos e limites', async () => {
  const c = new Client(app.base);
  const ok = await c.post('/api/contact', { name: 'Pessoa', email: email('contacto'), phone: '', subject: 'Encomenda', message: 'Olá, gostaria de saber prazos.', admin: true });
  assert.equal(ok.status, 201, JSON.stringify(ok.data));
  const bot = await c.post('/api/contact', { name: 'Bot', email: email('bot'), phone: '', subject: 'Encomenda', message: 'spam', website: 'http://spam' });
  assert.equal(bot.status, 200);
  const n = db.getDb().prepare('SELECT COUNT(*) AS n FROM contact_messages WHERE email = ?').get(email('bot')) as { n: number };
  assert.equal(n.n, 0, 'mensagem do robô descartada');
  assert.equal((await c.post('/api/contact', { name: 'P', email: 'invalido', subject: 'x', message: '' })).status, 422);
  const big = await fetch(app.base + '/api/contact', { method: 'POST', headers: { 'content-type': 'application/json', cookie: c.cookieHeader(), 'x-csrf-token': c.csrf }, body: JSON.stringify({ message: 'x'.repeat(70 * 1024) }) });
  assert.equal(big.status, 413);
});

test('páginas com dados pessoais não ficam em cache, mesmo sem sessão', async () => {
  const c = new Client(app.base);
  const o = await c.post('/api/orders', orderBody([{ slug: 'black-orkid', qty: 1 }]));
  const page = await c.get(`/encomenda/${o.data.code}?nova=1`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('cache-control') ?? '', /no-store/);
  assert.match((await c.get('/checkout')).headers.get('cache-control') ?? '', /no-store/);
  assert.doesNotMatch((await c.get('/loja')).headers.get('cache-control') ?? '', /no-store/);
});

test('registo repetido com o e-mail de outra pessoa não serve para lhe encher a caixa de correio', async () => {
  const target = email('vitima');
  const c = new Client(app.base);
  await c.post('/api/auth/register', { name: 'Vítima', email: target, phone: '', password: PASS, terms: true });
  const before = lastMail(app.root, target);
  assert.ok(before);
  const { readdirSync, readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const count = () => readdirSync(join(app.root, 'var', 'mail-outbox')).filter((f) => readFileSync(join(app.root, 'var', 'mail-outbox', f), 'utf8').startsWith(`Para: ${target}\n`)).length;
  const start = count();
  for (let i = 0; i < 8; i++) {
    limits.resetLimits(); // simula pedidos vindos de IPs diferentes…
    const { hit, LIMITS } = limits;
    for (let j = 0; j < i; j++) hit(`register-notice:${target}`, LIMITS.resetAccount); // …mas o contador por e-mail persiste
    const r = await c.post('/api/auth/register', { name: 'Atacante', email: target, phone: '', password: PASS, terms: true });
    assert.equal(r.status, 200);
  }
  assert.ok(count() - start <= 3, `avisos enviados: ${count() - start}`);
});
