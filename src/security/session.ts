// Sessões no servidor (token aleatório em cookie HttpOnly; só o hash é guardado)
// e protecção CSRF (token de duplo envio + verificação de Origin / Sec-Fetch-Site).
import { getDb } from '../db/index.ts';
import { config } from '../config.ts';
import { COOKIE, setCookie, HttpError, type Ctx, type User } from '../http.ts';
import { randomToken, sha256, safeEqual } from './crypto.ts';

const ABSOLUTE_TTL = 30 * 24 * 3600_000; // 30 dias
const IDLE_TTL = 7 * 24 * 3600_000;      // 7 dias sem actividade

export function loadSession(ctx: Ctx): void {
  const token = ctx.cookies[COOKIE.session];
  if (!token || token.length > 100) return;
  const hash = sha256(token);
  const now = Date.now();
  const row = getDb().prepare(`
    SELECT s.last_seen_at, s.expires_at, u.id, u.email, u.name, u.phone, u.role
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ?`).get(hash) as
    | { last_seen_at: number; expires_at: number; id: string; email: string; name: string; phone: string; role: 'customer' | 'admin' }
    | undefined;
  if (!row) return;
  if (row.expires_at < now || now - row.last_seen_at > IDLE_TTL) {
    getDb().prepare('DELETE FROM sessions WHERE token_hash = ?').run(hash);
    return;
  }
  if (now - row.last_seen_at > 5 * 60_000) {
    getDb().prepare('UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?').run(now, hash);
  }
  ctx.user = { id: row.id, email: row.email, name: row.name, phone: row.phone, role: row.role };
  ctx.sessionHash = hash;
}

/** Cria uma sessão nova (novo identificador: impede session fixation) e roda o token CSRF. */
export function createSession(ctx: Ctx, user: User): void {
  if (ctx.sessionHash) getDb().prepare('DELETE FROM sessions WHERE token_hash = ?').run(ctx.sessionHash);
  const token = randomToken();
  const now = Date.now();
  getDb().prepare('INSERT INTO sessions (token_hash, user_id, created_at, last_seen_at, expires_at) VALUES (?,?,?,?,?)')
    .run(sha256(token), user.id, now, now, now + ABSOLUTE_TTL);
  setCookie(ctx, COOKIE.session, token, { maxAge: ABSOLUTE_TTL / 1000 });
  ctx.user = user;
  ctx.sessionHash = sha256(token);
  rotateCsrf(ctx);
}

export function destroySession(ctx: Ctx): void {
  if (ctx.sessionHash) getDb().prepare('DELETE FROM sessions WHERE token_hash = ?').run(ctx.sessionHash);
  setCookie(ctx, COOKIE.session, '', { maxAge: 0 });
  ctx.user = null;
  ctx.sessionHash = null;
  rotateCsrf(ctx);
}

/** Termina todas as sessões de um utilizador (troca/recuperação de palavra-passe). */
export function destroyAllSessions(userId: string): void {
  getDb().prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
}

// ---------- CSRF ----------
export function ensureCsrf(ctx: Ctx): void {
  const existing = ctx.cookies[COOKIE.csrf];
  if (existing && /^[A-Za-z0-9_-]{43}$/.test(existing)) { ctx.csrf = existing; return; }
  rotateCsrf(ctx);
}

function rotateCsrf(ctx: Ctx): void {
  ctx.csrf = randomToken();
  setCookie(ctx, COOKIE.csrf, ctx.csrf, { maxAge: 30 * 24 * 3600 });
}

function expectedOrigin(ctx: Ctx): string {
  if (config.isProd) return new URL(config.publicBaseUrl).origin;
  // Desenvolvimento: aceitar a origem do próprio Host (localhost, 127.0.0.1, porta variável).
  return `http://${ctx.req.headers.host ?? ''}`;
}

/** Obrigatório em todos os métodos que alteram estado, incluindo login, registo e recuperação. */
export function verifyCsrf(ctx: Ctx): void {
  const origin = ctx.req.headers.origin;
  const site = ctx.req.headers['sec-fetch-site'];
  if (origin) {
    if (origin !== expectedOrigin(ctx)) throw new HttpError(403, 'Pedido recusado.');
  } else if (site && site !== 'same-origin') {
    throw new HttpError(403, 'Pedido recusado.');
  }
  const header = ctx.req.headers['x-csrf-token'];
  const cookie = ctx.cookies[COOKIE.csrf];
  // Token em falta é rejeitado (nunca ignorado).
  if (typeof header !== 'string' || !cookie || !safeEqual(header, cookie)) {
    throw new HttpError(403, 'A sessão expirou. Actualize a página e tente novamente.');
  }
}

export function requireUser(ctx: Ctx): User {
  if (!ctx.user) throw new HttpError(401, 'Inicie sessão para continuar.');
  return ctx.user;
}

/** O papel é relido da base de dados em cada operação administrativa. */
export function requireAdmin(ctx: Ctx): User {
  const u = requireUser(ctx);
  const row = getDb().prepare('SELECT role FROM users WHERE id = ?').get(u.id) as { role: string } | undefined;
  if (!row || row.role !== 'admin') throw new HttpError(404, 'Página não encontrada.');
  return u;
}
