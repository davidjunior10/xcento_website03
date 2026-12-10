// Limitação de pedidos em memória (janela deslizante simples).
// Para várias instâncias em produção, substituir por Redis mantendo a mesma interface.
type Bucket = { hits: number[] };
const buckets = new Map<string, Bucket>();

export type Limit = { max: number; windowMs: number };

export const LIMITS = {
  login: { max: 8, windowMs: 15 * 60_000 },
  loginAccount: { max: 5, windowMs: 15 * 60_000 },
  register: { max: 5, windowMs: 60 * 60_000 },
  reset: { max: 5, windowMs: 60 * 60_000 },
  resetAccount: { max: 3, windowMs: 60 * 60_000 },
  order: { max: 10, windowMs: 60 * 60_000 },
  form: { max: 6, windowMs: 60 * 60_000 },
  api: { max: 300, windowMs: 60_000 },
} satisfies Record<string, Limit>;

/** Regista uma tentativa e devolve false se o limite foi excedido. */
export function hit(key: string, limit: Limit, now = Date.now()): boolean {
  let b = buckets.get(key);
  if (!b) { b = { hits: [] }; buckets.set(key, b); }
  const since = now - limit.windowMs;
  while (b.hits.length && b.hits[0] <= since) b.hits.shift();
  if (b.hits.length >= limit.max) return false;
  b.hits.push(now);
  return true;
}

export function resetLimits(): void { buckets.clear(); }

// Limpeza periódica para não crescer sem limite.
setInterval(() => {
  const now = Date.now();
  for (const [k, b] of buckets) {
    if (!b.hits.length || now - b.hits[b.hits.length - 1] > 2 * 60 * 60_000) buckets.delete(k);
  }
}, 10 * 60_000).unref();
