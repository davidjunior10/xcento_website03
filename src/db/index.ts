// Base de dados com duas implementações e a mesma interface assíncrona:
// - Postgres (Supabase) quando existe DATABASE_URL: produção na Vercel, dados persistentes;
// - SQLite nativo do Node (node:sqlite) nos restantes casos: desenvolvimento e testes.
// Todas as consultas usam parâmetros (?), nunca interpolação de valores. No Postgres os ? passam a $1, $2…
// Identificadores expostos ao público são UUIDv4 (não sequenciais).
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import postgres from 'postgres';

export type Param = string | number | null;
export type RunResult = { changes: number };
export interface Queryable {
  all<T = any>(sql: string, ...params: Param[]): Promise<T[]>;
  get<T = any>(sql: string, ...params: Param[]): Promise<T | undefined>;
  run(sql: string, ...params: Param[]): Promise<RunResult>;
}
type Backend = Queryable & { kind: 'sqlite' | 'postgres'; transaction<T>(fn: (q: Queryable) => Promise<T>): Promise<T>; close(): Promise<void> };

const MIGRATIONS: string[] = [
  // 001: esquema inicial
  `
  CREATE TABLE categories (
    id TEXT PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    position INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE products (
    id TEXT PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    category_id TEXT NOT NULL REFERENCES categories(id),
    short_description TEXT NOT NULL,
    description TEXT NOT NULL,
    olfactory_notes TEXT,              -- NULL até a marca fornecer
    volume_ml INTEGER,
    price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
    promo_price_cents INTEGER CHECK (promo_price_cents >= 0),
    promo_starts_at TEXT,
    promo_ends_at TEXT,
    stock INTEGER CHECK (stock IS NULL OR stock >= 0),  -- NULL = stock não controlado online
    active INTEGER NOT NULL DEFAULT 1,
    featured INTEGER NOT NULL DEFAULT 0,
    is_new INTEGER NOT NULL DEFAULT 0,
    image TEXT NOT NULL,               -- nome-base das imagens processadas
    accent TEXT NOT NULL DEFAULT '#D6B36E', -- cor do laço, para pormenores da UI
    gallery_json TEXT NOT NULL DEFAULT '[]',
    position INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    name TEXT NOT NULL,
    phone TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer','admin')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    password_changed_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );
  CREATE INDEX sessions_user ON sessions(user_id);

  CREATE TABLE password_resets (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL,
    used_at INTEGER
  );

  CREATE TABLE addresses (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    label TEXT NOT NULL DEFAULT '',
    recipient TEXT NOT NULL,
    phone TEXT NOT NULL,
    province TEXT NOT NULL,
    municipality TEXT NOT NULL,
    neighborhood TEXT NOT NULL DEFAULT '',
    street TEXT NOT NULL,
    reference TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX addresses_user ON addresses(user_id);

  CREATE TABLE favorites (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, product_id)
  );

  CREATE TABLE orders (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    guest_token_hash TEXT,
    status TEXT NOT NULL,
    payment_method TEXT NOT NULL,
    payment_status TEXT NOT NULL DEFAULT 'pendente',
    customer_name TEXT NOT NULL,
    customer_email TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    province TEXT NOT NULL,
    municipality TEXT NOT NULL,
    neighborhood TEXT NOT NULL DEFAULT '',
    street TEXT NOT NULL,
    reference TEXT NOT NULL DEFAULT '',
    location_lat REAL,
    location_lng REAL,
    notes TEXT NOT NULL DEFAULT '',
    subtotal_cents INTEGER NOT NULL,
    delivery_cents INTEGER,            -- NULL = a confirmar pela equipa
    total_cents INTEGER NOT NULL,
    idempotency_key TEXT UNIQUE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX orders_user ON orders(user_id);

  CREATE TABLE order_items (
    order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id TEXT NOT NULL REFERENCES products(id),
    name TEXT NOT NULL,
    volume_ml INTEGER,
    unit_price_cents INTEGER NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    PRIMARY KEY (order_id, product_id)
  );

  CREATE TABLE order_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    status TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    actor TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE payment_events (
    provider TEXT NOT NULL,
    event_id TEXT NOT NULL,
    order_id TEXT,
    received_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (provider, event_id)
  );

  CREATE TABLE newsletter (
    email TEXT PRIMARY KEY COLLATE NOCASE,
    consent_at TEXT NOT NULL DEFAULT (datetime('now')),
    status TEXT NOT NULL DEFAULT 'pendente'
  );

  CREATE TABLE contact_messages (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT NOT NULL DEFAULT '',
    subject TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    handled INTEGER NOT NULL DEFAULT 0
  );
  `,
];

let backend: Backend | null = null;
const txStore = new AsyncLocalStorage<Queryable>();

function sqliteBackend(path: string): Backend {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const d = new DatabaseSync(path);
  d.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  d.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY)');
  const row = d.prepare('SELECT MAX(version) AS v FROM schema_migrations').get() as { v: number | null };
  for (let i = row.v ?? 0; i < MIGRATIONS.length; i++) {
    d.exec('BEGIN');
    try {
      d.exec(MIGRATIONS[i]);
      d.prepare('INSERT INTO schema_migrations (version) VALUES (?)').run(i + 1);
      d.exec('COMMIT');
    } catch (e) {
      d.exec('ROLLBACK');
      throw e;
    }
  }
  seed(d);
  const q: Queryable = {
    async all<T>(sql: string, ...p: Param[]) { return d.prepare(sql).all(...p) as T[]; },
    async get<T>(sql: string, ...p: Param[]) { return d.prepare(sql).get(...p) as T | undefined; },
    async run(sql: string, ...p: Param[]) { return { changes: Number(d.prepare(sql).run(...p).changes) }; },
  };
  // Uma só ligação: as transacções são feitas uma de cada vez.
  let chain: Promise<unknown> = Promise.resolve();
  return {
    kind: 'sqlite', ...q,
    transaction<T>(fn: (q: Queryable) => Promise<T>): Promise<T> {
      const run = chain.then(async () => {
        d.exec('BEGIN IMMEDIATE');
        try {
          const out = await fn(q);
          d.exec('COMMIT');
          return out;
        } catch (e) {
          d.exec('ROLLBACK');
          throw e;
        }
      });
      chain = run.catch(() => {});
      return run;
    },
    async close() { d.close(); },
  };
}

// Tradução do dialecto SQLite usado no código para Postgres (feita uma vez por instrução).
const pgCache = new Map<string, string>();
export function toPostgres(sql: string): string {
  let out = pgCache.get(sql);
  if (out) return out;
  out = sql.replace(/datetime\('now'\)/g, 'public.utc_now_text()').replace(/\bLIKE\b/g, 'ILIKE');
  if (/^\s*INSERT OR IGNORE INTO/i.test(out)) out = out.replace(/INSERT OR IGNORE INTO/i, 'INSERT INTO') + ' ON CONFLICT DO NOTHING';
  let n = 0;
  out = out.replace(/\?/g, () => `$${++n}`);
  pgCache.set(sql, out);
  return out;
}

function postgresBackend(url: string): Backend {
  const sql = postgres(url, {
    ssl: /localhost|127\.0\.0\.1/.test(url) ? false : 'require',
    prepare: false,          // compatível com o pooler do Supabase (modo transacção)
    max: 5,
    idle_timeout: 20,
    connect_timeout: 10,
    // COUNT(*) e colunas bigint chegam como número, tal como no SQLite.
    types: { bigint: { to: 20, from: [20], serialize: (x: number) => String(x), parse: (x: string) => Number(x) } },
  });
  const wrap = (s: postgres.Sql | postgres.TransactionSql): Queryable => ({
    async all<T>(text: string, ...p: Param[]) { return [...await s.unsafe(toPostgres(text), p as never[])] as T[]; },
    async get<T>(text: string, ...p: Param[]) { return (await s.unsafe(toPostgres(text), p as never[]))[0] as T | undefined; },
    async run(text: string, ...p: Param[]) { return { changes: (await s.unsafe(toPostgres(text), p as never[])).count }; },
  });
  return {
    kind: 'postgres', ...wrap(sql),
    async transaction<T>(fn: (q: Queryable) => Promise<T>): Promise<T> {
      return await sql.begin((t) => fn(wrap(t))) as T;
    },
    async close() { await sql.end({ timeout: 5 }); },
  };
}

/** Abre a base de dados: Postgres se houver URL, senão SQLite no caminho indicado. */
export function openDb(path: string, url?: string): void {
  backend = url ? postgresBackend(url) : sqliteBackend(path);
}

export function dbKind(): 'sqlite' | 'postgres' {
  if (!backend) throw new Error('Base de dados não inicializada');
  return backend.kind;
}

export async function closeDb(): Promise<void> {
  await backend?.close();
  backend = null;
}

function current(): Queryable {
  const t = txStore.getStore();
  if (t) return t;
  if (!backend) throw new Error('Base de dados não inicializada');
  return backend;
}

/** Acesso à base de dados; dentro de tx() usa automaticamente a transacção em curso. */
export const db: Queryable = {
  all: (sql, ...p) => current().all(sql, ...p),
  get: (sql, ...p) => current().get(sql, ...p),
  run: (sql, ...p) => current().run(sql, ...p),
};

/** Executa fn numa transacção (no SQLite, BEGIN IMMEDIATE evita corridas entre leitura e escrita). */
export async function tx<T>(fn: () => Promise<T>): Promise<T> {
  if (txStore.getStore()) return fn();
  if (!backend) throw new Error('Base de dados não inicializada');
  return backend.transaction((q) => txStore.run(q, fn));
}

// Catálogo confirmado a partir dos materiais da marca (cartazes de Novembro de 2026).
// Preço regular = valor "Antes" do cartaz. A VALIDAR PELA XCENTO.
// Descrições: apenas factos visíveis nas fotografias. Notas olfactivas: NULL até serem fornecidas.
function seed(d: DatabaseSync): void {
  const has = d.prepare('SELECT COUNT(*) AS n FROM categories').get() as { n: number };
  if (has.n > 0) return;
  const catId = randomUUID();
  d.prepare('INSERT INTO categories (id, slug, name, description, position) VALUES (?,?,?,?,?)').run(
    catId,
    'difusores',
    'Difusores em varetas',
    'Aroma contínuo para a casa, sem chama e sem electricidade.',
    1,
  );
  const products = [
    {
      slug: 'black-bonsoir', name: 'Black Bonsoir', ml: 270, price: 2458860, featured: 1, isNew: 0, accent: '#7A8A1E', pos: 1,
      short: 'Difusor em varetas de 270 ml, o maior formato da colecção.',
      desc: 'Frasco de vidro transparente de 270 ml com tampa dourada, rótulo verde-escuro com moldura dourada e laço de gorgorão verde-oliva. Difunde o aroma de forma contínua através das varetas, sem chama e sem electricidade.',
    },
    {
      slug: 'red-hipnoz', name: 'Red Hipnoz', ml: 220, price: 2084360, featured: 1, isNew: 0, accent: '#C2185B', pos: 2,
      short: 'Difusor em varetas de 220 ml com rótulo vinho e laço fúcsia.',
      desc: 'Frasco de vidro de 220 ml com tampa dourada, varetas naturais, rótulo oval vinho com ilustração floral dourada e laço de gorgorão fúcsia. Difunde o aroma de forma contínua, sem chama e sem electricidade.',
    },
    {
      slug: 'black-orkid', name: 'Black Orkid', ml: 150, price: 1602860, featured: 1, isNew: 0, accent: '#E0A21B', pos: 3,
      short: 'Difusor em varetas de 150 ml com rótulo dourado e laço âmbar.',
      desc: 'Frasco de vidro facetado de 150 ml com tampa dourada, rótulo dourado com orquídea negra e laço de gorgorão âmbar. Difunde o aroma de forma contínua, sem chama e sem electricidade.',
    },
    {
      slug: 'cristal-love', name: 'Cristal Love', ml: 130, price: 1284000, featured: 0, isNew: 0, accent: '#B39DDB', pos: 4,
      short: 'Difusor em varetas de 130 ml com rótulo lilás e laço lavanda.',
      desc: 'Frasco de vidro quadrado de 130 ml com tampa rosé, varetas pretas, rótulo lilás com ilustração floral e laço de gorgorão lavanda. Difunde o aroma de forma contínua, sem chama e sem electricidade.',
    },
  ];
  const ins = d.prepare(`INSERT INTO products
    (id, slug, name, category_id, short_description, description, olfactory_notes, volume_ml, price_cents,
     stock, active, featured, is_new, image, accent, gallery_json, position)
    VALUES (?,?,?,?,?,?,NULL,?,?,NULL,1,?,?,?,?,?,?)`);
  for (const p of products) {
    const gallery = p.slug === 'black-orkid' ? ['video:hero-still', 'video:hero-ending'] : [];
    ins.run(randomUUID(), p.slug, p.name, catId, p.short, p.desc, p.ml, p.price, p.featured, p.isNew, p.slug, p.accent, JSON.stringify(gallery), p.pos);
  }
}
