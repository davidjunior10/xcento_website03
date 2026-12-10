// Leitura do catálogo. Projecta apenas os campos que a interface precisa.
import { db } from './index.ts';

export type ProductRow = {
  id: string; slug: string; name: string; category_id: string; category_slug: string; category_name: string;
  short_description: string; description: string; olfactory_notes: string | null; volume_ml: number | null;
  price_cents: number; promo_price_cents: number | null; promo_starts_at: string | null; promo_ends_at: string | null;
  stock: number | null; active: number; featured: number; is_new: number; image: string; accent: string;
  gallery_json: string; position: number;
};

export type Product = ProductRow & {
  effective_price_cents: number;
  on_promo: boolean;
  availability: 'disponivel' | 'esgotado';
  gallery: string[];
};

/** O preço promocional só vale dentro da janela de datas (validado no servidor). */
export function decorate(p: ProductRow, now = new Date()): Product {
  const iso = now.toISOString();
  const promoValid = p.promo_price_cents !== null && p.promo_price_cents < p.price_cents &&
    (!p.promo_starts_at || p.promo_starts_at <= iso) && (!p.promo_ends_at || p.promo_ends_at >= iso);
  let gallery: string[] = [];
  try { gallery = (JSON.parse(p.gallery_json) as unknown[]).filter((g): g is string => typeof g === 'string'); } catch { /* vazio */ }
  return {
    ...p,
    effective_price_cents: promoValid ? p.promo_price_cents! : p.price_cents,
    on_promo: promoValid,
    availability: p.stock === null || p.stock > 0 ? 'disponivel' : 'esgotado',
    gallery,
  };
}

const BASE = `SELECT p.*, c.slug AS category_slug, c.name AS category_name
  FROM products p JOIN categories c ON c.id = p.category_id`;

// ORDER BY não aceita parâmetros: allowlist fechada.
const SORTS = {
  relevancia: 'p.featured DESC, p.position ASC',
  'preco-asc': 'COALESCE(p.promo_price_cents, p.price_cents) ASC',
  'preco-desc': 'COALESCE(p.promo_price_cents, p.price_cents) DESC',
  nome: 'lower(p.name) ASC',
  volume: 'p.volume_ml DESC',
} as const;
export type SortKey = keyof typeof SORTS;
export const SORT_KEYS = Object.keys(SORTS) as SortKey[];

function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (m) => '\\' + m);
}

export async function listProducts(opts: { q?: string; category?: string; sort?: SortKey; page?: number; perPage?: number } = {}): Promise<{ items: Product[]; total: number; page: number; pages: number }> {
  const where: string[] = ['p.active = 1'];
  const args: (string | number)[] = [];
  if (opts.q) {
    const like = `%${escapeLike(opts.q.slice(0, 60))}%`;
    where.push("(p.name LIKE ? ESCAPE '\\' OR p.short_description LIKE ? ESCAPE '\\' OR c.name LIKE ? ESCAPE '\\')");
    args.push(like, like, like);
  }
  if (opts.category) { where.push('c.slug = ?'); args.push(opts.category); }
  const order = SORTS[opts.sort && opts.sort in SORTS ? opts.sort : 'relevancia'];
  const perPage = Math.min(48, Math.max(1, opts.perPage ?? 12));
  const total = (await db.get(`SELECT COUNT(*) AS n FROM products p JOIN categories c ON c.id = p.category_id WHERE ${where.join(' AND ')}`, ...args) as { n: number }).n;
  const pages = Math.max(1, Math.ceil(total / perPage));
  const page = Math.min(pages, Math.max(1, Math.floor(opts.page ?? 1)));
  const rows = await db.all(`${BASE} WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ? OFFSET ?`, ...args, perPage, (page - 1) * perPage) as ProductRow[];
  return { items: rows.map((r) => decorate(r)), total, page, pages };
}

export async function getProductBySlug(slug: string): Promise<Product | null> {
  const row = await db.get(`${BASE} WHERE p.slug = ? AND p.active = 1`, slug) as ProductRow | undefined;
  return row ? decorate(row) : null;
}

export async function getProductsByIds(ids: string[]): Promise<Product[]> {
  if (!ids.length) return [];
  const ph = ids.map(() => '?').join(',');
  return (await db.all(`${BASE} WHERE p.id IN (${ph})`, ...ids) as ProductRow[]).map((r) => decorate(r));
}

export async function getProductsBySlugs(slugs: string[]): Promise<Product[]> {
  if (!slugs.length) return [];
  const ph = slugs.map(() => '?').join(',');
  return (await db.all(`${BASE} WHERE p.slug IN (${ph}) AND p.active = 1`, ...slugs) as ProductRow[]).map((r) => decorate(r));
}

export async function relatedProducts(p: Product, limit = 3): Promise<Product[]> {
  return (await db.all(`${BASE} WHERE p.active = 1 AND p.id != ? ORDER BY (p.category_id = ?) DESC, p.position ASC LIMIT ?`, p.id, p.category_id, limit) as ProductRow[]).map((r) => decorate(r));
}

export async function listCategories(): Promise<{ slug: string; name: string; description: string; count: number }[]> {
  return await db.all(`SELECT c.slug, c.name, c.description, COUNT(p.id) AS count
    FROM categories c LEFT JOIN products p ON p.category_id = c.id AND p.active = 1
    GROUP BY c.id ORDER BY c.position`, ) as { slug: string; name: string; description: string; count: number }[];
}

/** Campos seguros para a API pública. */
export function publicProduct(p: Product) {
  return {
    id: p.id, slug: p.slug, name: p.name, category: p.category_slug, categoryName: p.category_name,
    short: p.short_description, volumeMl: p.volume_ml, price: p.price_cents, effectivePrice: p.effective_price_cents,
    onPromo: p.on_promo, availability: p.availability, image: p.image, accent: p.accent,
  };
}
