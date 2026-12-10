// Base de dados: SQLite nativo do Node (node:sqlite).
// Todas as consultas usam parâmetros (?), nunca interpolação de valores.
// Identificadores expostos ao público são UUIDv4 (não sequenciais).
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';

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

let db: DatabaseSync | null = null;

export function openDb(path: string): DatabaseSync {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const d = new DatabaseSync(path);
  d.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  d.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY)');
  const row = d.prepare('SELECT MAX(version) AS v FROM schema_migrations').get() as { v: number | null };
  const current = row.v ?? 0;
  for (let i = current; i < MIGRATIONS.length; i++) {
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
  db = d;
  return d;
}

export function getDb(): DatabaseSync {
  if (!db) throw new Error('Base de dados não inicializada');
  return db;
}

/** Executa fn numa transacção de escrita (BEGIN IMMEDIATE evita corridas entre leitura e escrita). */
export function tx<T>(fn: () => T): T {
  const d = getDb();
  d.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    d.exec('COMMIT');
    return out;
  } catch (e) {
    d.exec('ROLLBACK');
    throw e;
  }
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
