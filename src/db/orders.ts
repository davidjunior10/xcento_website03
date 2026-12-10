// Encomendas: preços, totais e stock são calculados e validados SEMPRE no servidor.
import { randomUUID } from 'node:crypto';
import { db, tx } from './index.ts';
import { getProductsBySlugs } from './catalog.ts';
import { config } from '../config.ts';
import { HttpError } from '../http.ts';
import { orderCode, randomToken, sha256 } from '../security/crypto.ts';

export const ORDER_STATUSES = ['aguarda_pagamento', 'pago', 'em_preparacao', 'enviada', 'entregue', 'cancelada'] as const;
export type OrderStatus = typeof ORDER_STATUSES[number];

export const STATUS_LABEL: Record<OrderStatus, string> = {
  aguarda_pagamento: 'A aguardar pagamento',
  pago: 'Pagamento confirmado',
  em_preparacao: 'Em preparação',
  enviada: 'Em entrega',
  entregue: 'Entregue',
  cancelada: 'Cancelada',
};

// Transições permitidas (impede saltos arbitrários de estado).
const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  aguarda_pagamento: ['pago', 'cancelada'],
  pago: ['em_preparacao', 'cancelada'],
  em_preparacao: ['enviada', 'cancelada'],
  enviada: ['entregue'],
  entregue: [],
  cancelada: [],
};

export const MAX_QTY = 10;
export const MAX_LINES = 20;

export type CartLine = { slug: string; qty: number };

export type Quote = {
  lines: { productId: string; slug: string; name: string; volumeMl: number | null; image: string; unitCents: number; qty: number; lineCents: number; available: boolean }[];
  subtotalCents: number;
  deliveryCents: number | null;
  totalCents: number;
  problems: string[];
};

/** Normaliza o carrinho (junta duplicados, limita quantidades) e calcula preços actuais. */
export async function quote(items: CartLine[], province?: string): Promise<Quote> {
  const merged = new Map<string, number>();
  for (const it of items.slice(0, MAX_LINES)) merged.set(it.slug, Math.min(MAX_QTY, (merged.get(it.slug) ?? 0) + it.qty));
  const products = await getProductsBySlugs([...merged.keys()]);
  const bySlug = new Map(products.map((p) => [p.slug, p]));
  const problems: string[] = [];
  const lines: Quote['lines'] = [];
  for (const [slug, qty] of merged) {
    const p = bySlug.get(slug);
    if (!p) { problems.push('Um dos produtos do carrinho já não está disponível e foi retirado.'); continue; }
    const available = p.stock === null || p.stock >= qty;
    if (!available) problems.push(`${p.name}: só ${p.stock} unidade(s) disponível(is).`);
    lines.push({ productId: p.id, slug, name: p.name, volumeMl: p.volume_ml, image: p.image, unitCents: p.effective_price_cents, qty, lineCents: p.effective_price_cents * qty, available });
  }
  const subtotalCents = lines.reduce((s, l) => s + l.lineCents, 0);
  const deliveryCents = province && province in config.deliveryFees ? config.deliveryFees[province] : null;
  return { lines, subtotalCents, deliveryCents, totalCents: subtotalCents + (deliveryCents ?? 0), problems };
}

export type NewOrder = {
  items: CartLine[];
  customer: { name: string; email: string; phone: string };
  address: { province: string; municipality: string; neighborhood: string; street: string; reference: string };
  location: { lat: number; lng: number } | null;
  notes: string;
  paymentMethod: string;
  idempotencyKey: string;
  userId: string | null;
};

export async function createOrder(o: NewOrder): Promise<{ id: string; code: string; guestToken: string | null; totalCents: number; deliveryPending: boolean; reused: boolean }> {
  return tx(async () => {
    // Idempotência: repetir o mesmo pedido devolve a mesma encomenda (duplo clique, nova tentativa de rede).
    const existing = await db.get('SELECT id, code, user_id, total_cents, delivery_cents FROM orders WHERE idempotency_key = ?', o.idempotencyKey) as
      | { id: string; code: string; user_id: string | null; total_cents: number; delivery_cents: number | null } | undefined;
    if (existing) {
      if (existing.user_id !== o.userId) throw new HttpError(409, 'Pedido duplicado.');
      return { id: existing.id, code: existing.code, guestToken: null, totalCents: existing.total_cents, deliveryPending: existing.delivery_cents === null, reused: true };
    }

    const q = await quote(o.items, o.address.province);
    if (!q.lines.length) throw new HttpError(400, 'O carrinho está vazio.');
    if (q.problems.length) throw new HttpError(409, q.problems.join(' '));

    // Reserva de stock atómica: a verificação e a alteração são a mesma instrução.
    for (const l of q.lines) {
      const row = await db.get<{ stock: number | null }>('SELECT stock FROM products WHERE id = ?', l.productId);
      if (!row || row.stock === null) continue;
      const r = await db.run("UPDATE products SET stock = stock - ?, updated_at = datetime('now') WHERE id = ? AND stock IS NOT NULL AND stock >= ?", l.qty, l.productId, l.qty);
      if (r.changes !== 1) throw new HttpError(409, `${l.name}: stock insuficiente.`);
    }

    const id = randomUUID();
    const code = orderCode();
    const guestToken = o.userId ? null : randomToken();
    await db.run(`INSERT INTO orders (id, code, user_id, guest_token_hash, status, payment_method, customer_name, customer_email,
        customer_phone, province, municipality, neighborhood, street, reference, location_lat, location_lng, notes,
        subtotal_cents, delivery_cents, total_cents, idempotency_key)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, 
      id, code, o.userId, guestToken ? sha256(guestToken) : null, 'aguarda_pagamento', o.paymentMethod,
      o.customer.name, o.customer.email, o.customer.phone, o.address.province, o.address.municipality,
      o.address.neighborhood, o.address.street, o.address.reference, o.location?.lat ?? null, o.location?.lng ?? null,
      o.notes, q.subtotalCents, q.deliveryCents, q.totalCents, o.idempotencyKey,
    );
    for (const l of q.lines) await db.run('INSERT INTO order_items (order_id, product_id, name, volume_ml, unit_price_cents, quantity) VALUES (?,?,?,?,?,?)', id, l.productId, l.name, l.volumeMl, l.unitCents, l.qty);
    await db.run('INSERT INTO order_events (order_id, status, note, actor) VALUES (?,?,?,?)', id, 'aguarda_pagamento', 'Encomenda criada', o.userId ? 'cliente' : 'visitante');
    return { id, code, guestToken, totalCents: q.totalCents, deliveryPending: q.deliveryCents === null, reused: false };
  });
}

export type OrderView = {
  id: string; code: string; status: OrderStatus; payment_method: string; payment_status: string;
  customer_name: string; customer_email: string; customer_phone: string; province: string; municipality: string;
  neighborhood: string; street: string; reference: string; notes: string; subtotal_cents: number;
  delivery_cents: number | null; total_cents: number; created_at: string;
  items: { name: string; volume_ml: number | null; unit_price_cents: number; quantity: number; slug: string; image: string }[];
  events: { status: string; note: string; created_at: string }[];
};

const ORDER_COLS = `id, code, status, payment_method, payment_status, customer_name, customer_email, customer_phone, province,
  municipality, neighborhood, street, reference, notes, subtotal_cents, delivery_cents, total_cents, created_at`;

async function hydrate(o: Omit<OrderView, 'items' | 'events'>): Promise<OrderView> {
  const items = await db.all(`SELECT oi.name, oi.volume_ml, oi.unit_price_cents, oi.quantity, p.slug, p.image
    FROM order_items oi JOIN products p ON p.id = oi.product_id WHERE oi.order_id = ?`, o.id) as OrderView['items'];
  const events = await db.all('SELECT status, note, created_at FROM order_events WHERE order_id = ? ORDER BY id', o.id) as OrderView['events'];
  return { ...o, items, events };
}

/** Encomenda de um cliente: a posse é verificada na própria consulta (IDOR → 404). */
export async function getOrderForUser(code: string, userId: string): Promise<OrderView | null> {
  const o = await db.get(`SELECT ${ORDER_COLS} FROM orders WHERE code = ? AND user_id = ?`, code, userId) as Omit<OrderView, 'items' | 'events'> | undefined;
  return o ? await hydrate(o) : null;
}

export async function getOrderForGuest(code: string, token: string): Promise<OrderView | null> {
  const o = await db.get(`SELECT ${ORDER_COLS} FROM orders WHERE code = ? AND user_id IS NULL AND guest_token_hash = ?`, code, sha256(token)) as Omit<OrderView, 'items' | 'events'> | undefined;
  return o ? await hydrate(o) : null;
}

export async function listOrdersForUser(userId: string): Promise<Omit<OrderView, 'items' | 'events'>[]> {
  return await db.all(`SELECT ${ORDER_COLS} FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 100`, userId) as Omit<OrderView, 'items' | 'events'>[];
}

// ---------- administração ----------
export async function adminListOrders(status?: string): Promise<Omit<OrderView, 'items' | 'events'>[]> {
  if (status && (ORDER_STATUSES as readonly string[]).includes(status)) {
    return await db.all(`SELECT ${ORDER_COLS} FROM orders WHERE status = ? ORDER BY created_at DESC LIMIT 200`, status) as Omit<OrderView, 'items' | 'events'>[];
  }
  return await db.all(`SELECT ${ORDER_COLS} FROM orders ORDER BY created_at DESC LIMIT 200`, ) as Omit<OrderView, 'items' | 'events'>[];
}

export async function adminGetOrder(code: string): Promise<OrderView | null> {
  const o = await db.get(`SELECT ${ORDER_COLS} FROM orders WHERE code = ?`, code) as Omit<OrderView, 'items' | 'events'> | undefined;
  return o ? await hydrate(o) : null;
}

export async function changeStatus(code: string, to: OrderStatus, actor: string, note = '', opts: { deliveryCents?: number } = {}): Promise<void> {
  await tx(async () => {
    const o = await db.get('SELECT id, status, subtotal_cents FROM orders WHERE code = ?', code) as { id: string; status: OrderStatus; subtotal_cents: number } | undefined;
    if (!o) throw new HttpError(404, 'Encomenda não encontrada.');
    if (!TRANSITIONS[o.status].includes(to)) throw new HttpError(409, `Não é possível passar de "${STATUS_LABEL[o.status]}" para "${STATUS_LABEL[to]}".`);
    const payment = to === 'pago' ? 'confirmado' : null;
    // Actualização condicional ao estado lido: impede transições concorrentes.
    const r = await db.run(`UPDATE orders SET status = ?, payment_status = COALESCE(?, payment_status), updated_at = datetime('now') WHERE id = ? AND status = ?`, to, payment, o.id, o.status);
    if (r.changes !== 1) throw new HttpError(409, 'A encomenda foi alterada entretanto. Actualize a página.');
    if (to === 'cancelada') {
      // Devolve o stock controlado.
      const items = await db.all('SELECT product_id, quantity FROM order_items WHERE order_id = ?', o.id) as { product_id: string; quantity: number }[];
      for (const it of items) await db.run('UPDATE products SET stock = stock + ? WHERE id = ? AND stock IS NOT NULL', it.quantity, it.product_id);
    }
    await db.run('INSERT INTO order_events (order_id, status, note, actor) VALUES (?,?,?,?)', o.id, to, note.slice(0, 300), actor);
  });
}

export async function setDeliveryFee(code: string, deliveryCents: number, actor: string): Promise<void> {
  await tx(async () => {
    const r = await db.run(`UPDATE orders SET delivery_cents = ?, total_cents = subtotal_cents + ?, updated_at = datetime('now')
      WHERE code = ? AND status = 'aguarda_pagamento'`, deliveryCents, deliveryCents, code);
    if (r.changes !== 1) throw new HttpError(409, 'Só é possível definir a entrega antes da confirmação do pagamento.');
    const o = await db.get('SELECT id FROM orders WHERE code = ?', code) as { id: string };
    await db.run('INSERT INTO order_events (order_id, status, note, actor) VALUES (?,?,?,?)', o.id, 'aguarda_pagamento', 'Custo de entrega definido', actor);
  });
}
