// Arranque da aplicação para testes: base de dados temporária, porta aleatória e cliente com cookies.
import { mkdtempSync, rmSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export const WEBHOOK_SECRET = 'segredo-de-teste-apenas-local-0123456789';

export async function startApp(): Promise<{ base: string; port: number; close: () => Promise<void>; root: string }> {
  const dir = mkdtempSync(join(tmpdir(), 'xcento-test-'));
  process.env.DATABASE_PATH = join(dir, 'test.db');
  process.env.NODE_ENV = 'test';
  process.env.MCX_API_BASE_URL = 'https://sandbox.invalid';
  process.env.MCX_API_KEY = 'chave-de-teste';
  process.env.MCX_WEBHOOK_SECRET = WEBHOOK_SECRET;
  const { config, ROOT } = await import('../src/config.ts');
  const { openDb } = await import('../src/db/index.ts');
  const { createApp } = await import('../src/app.ts');
  openDb(config.databasePath);
  const server: Server = createServer(createApp());
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as AddressInfo).port;
  return {
    base: `http://127.0.0.1:${port}`, port, root: ROOT,
    close: async () => { await new Promise((r) => server.close(r)); await (await import('../src/db/index.ts')).closeDb(); try { rmSync(dir, { recursive: true, force: true }); } catch { /* Windows: a base de dados ainda aberta é apagada pelo sistema mais tarde */ } },
  };
}

export class Client {
  jar = new Map<string, string>();
  base: string;
  constructor(base: string) { this.base = base; }
  cookieHeader(): string { return [...this.jar].map(([k, v]) => `${k}=${v}`).join('; '); }
  store(res: Response): void {
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      const k = pair.slice(0, i); const v = pair.slice(i + 1);
      if (/Max-Age=0/i.test(c) || v === '') this.jar.delete(k); else this.jar.set(k, v);
    }
  }
  get csrf(): string { return this.jar.get('xc_csrf') ?? ''; }
  async get(path: string, headers: Record<string, string> = {}): Promise<Response> {
    const res = await fetch(this.base + path, { headers: { cookie: this.cookieHeader(), ...headers }, redirect: 'manual' });
    this.store(res);
    return res;
  }
  async send(method: string, path: string, body?: unknown, headers: Record<string, string> = {}, opts: { csrf?: boolean } = {}): Promise<{ status: number; data: any; res: Response }> {
    if (!this.csrf && opts.csrf !== false) await this.get('/robots.txt');
    const h: Record<string, string> = { cookie: this.cookieHeader(), 'content-type': 'application/json', ...headers };
    if (opts.csrf !== false) h['x-csrf-token'] = this.csrf;
    const res = await fetch(this.base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual' });
    this.store(res);
    let data: any = null;
    try { data = await res.json(); } catch { /* sem corpo */ }
    return { status: res.status, data, res };
  }
  post(path: string, body?: unknown, headers?: Record<string, string>, opts?: { csrf?: boolean }) { return this.send('POST', path, body, headers, opts); }
}

/** Pedido HTTP cru (sem normalização do caminho pelo fetch). */
export function rawGet(port: number, path: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path, method: 'GET' }, (res) => { res.resume(); resolve(res.statusCode ?? 0); });
    req.on('error', reject); req.end();
  });
}

/** Última mensagem do correio de desenvolvimento enviada para um endereço. */
export function lastMail(root: string, to: string): string | null {
  const dir = join(root, 'var', 'mail-outbox');
  let files: string[] = [];
  try { files = readdirSync(dir); } catch { return null; }
  const hits = files.map((f) => join(dir, f)).filter((f) => readFileSync(f, 'utf8').startsWith(`Para: ${to}\n`))
    .sort((a, b) => statSync(a).mtimeMs - statSync(b).mtimeMs);
  return hits.length ? readFileSync(hits[hits.length - 1], 'utf8') : null;
}

export function cleanupMail(root: string, needle: string): void {
  const dir = join(root, 'var', 'mail-outbox');
  try { for (const f of readdirSync(dir)) { const p = join(dir, f); if (readFileSync(p, 'utf8').includes(needle)) rmSync(p); } } catch { /* sem pasta */ }
}

export const uuid = () => crypto.randomUUID();
