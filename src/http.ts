// Camada HTTP mínima: contexto do pedido, cookies, corpo com limites,
// encaminhamento, cabeçalhos de segurança e ficheiros estáticos.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { resolve, sep, extname } from 'node:path';
import { createGzip } from 'node:zlib';
import { randomBytes } from 'node:crypto';
import { config, ROOT } from './config.ts';

export type User = { id: string; email: string; name: string; phone: string; role: 'customer' | 'admin' };

export type Ctx = {
  req: IncomingMessage;
  res: ServerResponse;
  method: string;
  url: URL;
  path: string;
  params: Record<string, string>;
  cookies: Record<string, string>;
  ip: string;
  nonce: string;
  user: User | null;
  sessionHash: string | null;
  csrf: string;
};

export class HttpError extends Error {
  status: number;
  publicMessage: string;
  details?: Record<string, string>;
  constructor(status: number, publicMessage: string, details?: Record<string, string>) {
    super(publicMessage);
    this.status = status;
    this.publicMessage = publicMessage;
    this.details = details;
  }
}

// ---------- cookies ----------
export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k && !(k in out)) {
      try { out[k] = decodeURIComponent(v); } catch { /* cookie malformada: ignorar */ }
    }
  }
  return out;
}

// Em produção (HTTPS) os cookies usam o prefixo __Host- (Secure, Path=/, sem Domain):
// impede que um subdomínio comprometido os sobreponha.
export const COOKIE = {
  session: config.isProd ? '__Host-xc_sid' : 'xc_sid',
  csrf: config.isProd ? '__Host-xc_csrf' : 'xc_csrf',
  guestOrders: config.isProd ? '__Host-xc_go' : 'xc_go',
};

export function setCookie(ctx: Ctx, name: string, value: string, opts: { maxAge?: number; httpOnly?: boolean } = {}): void {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'SameSite=Lax'];
  if (opts.httpOnly !== false) parts.push('HttpOnly');
  if (config.isProd) parts.push('Secure');
  if (opts.maxAge !== undefined) parts.push(`Max-Age=${Math.floor(opts.maxAge)}`);
  const prev = ctx.res.getHeader('Set-Cookie');
  const list = Array.isArray(prev) ? prev : prev ? [String(prev)] : [];
  ctx.res.setHeader('Set-Cookie', [...list, parts.join('; ')]);
}

// ---------- corpo ----------
export async function readBody(req: IncomingMessage, limit = 64 * 1024): Promise<Buffer> {
  const declared = Number(req.headers['content-length'] ?? 0);
  if (declared > limit) throw new HttpError(413, 'Pedido demasiado grande.');
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > limit) throw new HttpError(413, 'Pedido demasiado grande.');
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}

/** JSON apenas com Content-Type application/json (bloqueia pedidos "simples" text/plain cross-site). */
export async function readJson(ctx: Ctx, limit?: number): Promise<unknown> {
  const ct = String(ctx.req.headers['content-type'] ?? '');
  if (!ct.toLowerCase().startsWith('application/json')) throw new HttpError(415, 'Formato de pedido não suportado.');
  const raw = await readBody(ctx.req, limit);
  try { return JSON.parse(raw.toString('utf8')); } catch { throw new HttpError(400, 'Pedido inválido.'); }
}

// ---------- respostas ----------
export function securityHeaders(res: ServerResponse, nonce: string): void {
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}'`,
    "style-src 'self'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(config.isProd ? ['upgrade-insecure-requests'] : []),
  ].join('; '));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), payment=(), usb=(), geolocation=(self)');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  if (config.isProd) res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
}

function compressible(ctx: Ctx): boolean {
  return /\bgzip\b/.test(String(ctx.req.headers['accept-encoding'] ?? ''));
}

export function send(ctx: Ctx, status: number, body: string | Buffer, type: string, extra: Record<string, string> = {}): void {
  const { res } = ctx;
  res.statusCode = status;
  res.setHeader('Content-Type', type);
  for (const [k, v] of Object.entries(extra)) res.setHeader(k, v);
  const buf = typeof body === 'string' ? Buffer.from(body) : body;
  if (buf.length > 1024 && compressible(ctx) && /text|json|xml|javascript|svg/.test(type)) {
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Vary', 'Accept-Encoding');
    const gz = createGzip();
    gz.pipe(res);
    gz.end(buf);
  } else {
    res.setHeader('Content-Length', buf.length);
    res.end(ctx.method === 'HEAD' ? undefined : buf);
  }
}

// Páginas que podem mostrar dados pessoais mesmo sem sessão (encomenda de visitante, checkout).
const PRIVATE_PAGES = /^\/(encomenda|checkout|carrinho|favoritos|conta|admin)(\/|$)/;

export function html(ctx: Ctx, status: number, body: string): void {
  // Páginas personalizadas (sessão) não ficam em caches partilhadas.
  send(ctx, status, body, 'text/html; charset=utf-8', {
    'Cache-Control': ctx.user || PRIVATE_PAGES.test(ctx.path) ? 'private, no-store' : 'private, no-cache',
  });
}

export function json(ctx: Ctx, status: number, data: unknown): void {
  send(ctx, status, JSON.stringify(data), 'application/json; charset=utf-8', { 'Cache-Control': 'no-store' });
}

export function redirect(ctx: Ctx, location: string, status = 303): void {
  // Só destinos internos relativos.
  ctx.res.statusCode = status;
  ctx.res.setHeader('Location', location.startsWith('/') && !location.startsWith('//') ? location : '/');
  ctx.res.end();
}

// ---------- estáticos ----------
const PUBLIC_DIR = resolve(ROOT, 'public');
const TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

/** Serve ficheiros de public/ com verificação de limites por segmento (path traversal). */
export function serveStatic(ctx: Ctx): boolean {
  if (ctx.method !== 'GET' && ctx.method !== 'HEAD') return false;
  let rel: string;
  try { rel = decodeURIComponent(ctx.path); } catch { return false; }
  if (rel.includes('\0') || rel.includes('\\') || rel.split('/').some((s) => s === '..')) return false;
  const target = resolve(PUBLIC_DIR, '.' + rel);
  if (target !== PUBLIC_DIR && !target.startsWith(PUBLIC_DIR + sep)) return false;
  const type = TYPES[extname(target).toLowerCase()];
  if (!type) return false;
  let st;
  try { st = statSync(target); } catch { return false; }
  if (!st.isFile()) return false;

  const res = ctx.res;
  res.setHeader('Content-Type', type);
  // CSS/JS levam ?v=<versão> nos URLs; activos podem ficar em cache longa.
  const versioned = ctx.url.searchParams.has('v');
  res.setHeader('Cache-Control', versioned || /\/assets\//.test(rel) ? 'public, max-age=31536000, immutable' : 'public, max-age=3600');
  res.setHeader('Last-Modified', st.mtime.toUTCString());

  // Pedidos Range (necessários para <video> em alguns navegadores).
  const range = ctx.req.headers.range;
  if (range && /^bytes=\d*-\d*$/.test(range)) {
    const [s, e] = range.slice(6).split('-');
    const start = s ? Number(s) : Math.max(0, st.size - Number(e));
    const end = s && e ? Math.min(Number(e), st.size - 1) : st.size - 1;
    if (start > end || start >= st.size) {
      res.statusCode = 416;
      res.setHeader('Content-Range', `bytes */${st.size}`);
      res.end();
      return true;
    }
    res.statusCode = 206;
    res.setHeader('Content-Range', `bytes ${start}-${end}/${st.size}`);
    res.setHeader('Content-Length', end - start + 1);
    res.setHeader('Accept-Ranges', 'bytes');
    if (ctx.method === 'HEAD') { res.end(); return true; }
    createReadStream(target, { start, end }).pipe(res);
    return true;
  }
  res.setHeader('Accept-Ranges', 'bytes');
  if (/text|javascript|svg/.test(type) && compressible(ctx)) {
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Vary', 'Accept-Encoding');
    if (ctx.method === 'HEAD') { res.end(); return true; }
    createReadStream(target).pipe(createGzip()).pipe(res);
  } else {
    res.setHeader('Content-Length', st.size);
    if (ctx.method === 'HEAD') { res.end(); return true; }
    createReadStream(target).pipe(res);
  }
  return true;
}

// ---------- router ----------
type Handler = (ctx: Ctx) => Promise<void> | void;
type Route = { method: string; re: RegExp; keys: string[]; handler: Handler };

export class Router {
  routes: Route[] = [];
  add(method: string, pattern: string, handler: Handler): this {
    const keys: string[] = [];
    const re = new RegExp('^' + pattern.replace(/:([a-zA-Z]+)/g, (_, k: string) => { keys.push(k); return '([^/]+)'; }) + '/?$');
    this.routes.push({ method, re, keys, handler });
    return this;
  }
  get(p: string, h: Handler) { return this.add('GET', p, h); }
  post(p: string, h: Handler) { return this.add('POST', p, h); }
  put(p: string, h: Handler) { return this.add('PUT', p, h); }
  del(p: string, h: Handler) { return this.add('DELETE', p, h); }

  match(method: string, path: string): { handler: Handler; params: Record<string, string> } | 'method' | null {
    let pathMatched = false;
    for (const r of this.routes) {
      const m = r.re.exec(path);
      if (!m) continue;
      pathMatched = true;
      const want = method === 'HEAD' ? 'GET' : method;
      if (r.method !== want) continue;
      const params: Record<string, string> = {};
      r.keys.forEach((k, i) => {
        try { params[k] = decodeURIComponent(m[i + 1]); } catch { params[k] = ''; }
      });
      return { handler: r.handler, params };
    }
    return pathMatched ? 'method' : null;
  }
}

export function newNonce(): string {
  return randomBytes(16).toString('base64');
}

export function clientIp(req: IncomingMessage): string {
  if (config.trustProxy) {
    // Com um proxy de confiança à frente, o último endereço da cadeia é o que ele viu.
    const xff = String(req.headers['x-forwarded-for'] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    if (xff.length) return xff[xff.length - 1];
  }
  return req.socket.remoteAddress ?? 'desconhecido';
}
