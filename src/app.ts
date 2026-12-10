// Montagem da aplicação: cada pedido passa pela mesma sequência,
// cabeçalhos de segurança → ficheiros estáticos → sessão → CSRF → limites → rota → erros.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { config } from './config.ts';
import {
  Router, HttpError, parseCookies, securityHeaders, serveStatic, newNonce, clientIp, html, type Ctx,
} from './http.ts';
import { loadSession, ensureCsrf, verifyCsrf } from './security/session.ts';
import { hit, LIMITS } from './security/ratelimit.ts';
import { registerPages } from './routes/pages.ts';
import { registerApi, apiError } from './routes/api.ts';
import { errorPage } from './views/info.ts';

const STATE_CHANGING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const ALLOWED_METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'DELETE']);
// Webhooks de pagamento não têm cookie nem token: são autenticados por assinatura HMAC.
const CSRF_EXEMPT = /^\/api\/payments\/webhook\/[a-z0-9-]+\/?$/;
// Em modo só de consulta (sem base de dados persistente) continuam permitidos os pedidos que não gravam nada.
const READONLY_ALLOWED = /^\/api\/(cart\/quote|auth\/logout)\/?$/;
const READONLY_MESSAGE = `As encomendas e contas online ainda não estão activas nesta versão do site. Encomende pelo WhatsApp ${config.contact.phones[0]}.`;

export function createApp(): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  const router = new Router();
  registerPages(router);
  registerApi(router);

  return async function handle(req, res) {
    const nonce = newNonce();
    securityHeaders(res, nonce);

    let url: URL;
    try {
      url = new URL(req.url ?? '/', 'http://localhost');
    } catch {
      res.statusCode = 400; res.end(); return;
    }
    const ctx: Ctx = {
      req, res,
      method: (req.method ?? 'GET').toUpperCase(),
      url,
      path: url.pathname,
      params: {},
      cookies: parseCookies(req.headers.cookie),
      ip: clientIp(req),
      nonce,
      user: null,
      sessionHash: null,
      csrf: '',
    };
    const isApi = ctx.path.startsWith('/api/');

    try {
      if (!ALLOWED_METHODS.has(ctx.method)) throw new HttpError(405, 'Método não permitido.');
      if (ctx.path.length > 512 || ctx.path.includes('\0')) throw new HttpError(404, 'Página não encontrada.');

      // Estáticos primeiro: não tocam na base de dados nem em sessões.
      if ((ctx.method === 'GET' || ctx.method === 'HEAD') && serveStatic(ctx)) return;

      if (isApi && !hit(`api:${ctx.ip}`, LIMITS.api)) throw new HttpError(429, 'Demasiados pedidos. Aguarde um momento.');

      if (config.readOnlyCommerce && STATE_CHANGING.has(ctx.method) && !READONLY_ALLOWED.test(ctx.path)) {
        throw new HttpError(503, READONLY_MESSAGE);
      }

      await loadSession(ctx);
      ensureCsrf(ctx);
      if (STATE_CHANGING.has(ctx.method) && !CSRF_EXEMPT.test(ctx.path)) verifyCsrf(ctx);

      const m = router.match(ctx.method, ctx.path);
      if (m === null) throw new HttpError(404, 'A página que procura não existe ou mudou de endereço.');
      if (m === 'method') throw new HttpError(405, 'Método não permitido.');
      ctx.params = m.params;
      await m.handler(ctx);
    } catch (err) {
      if (res.headersSent) { res.end(); return; }
      const e = err instanceof HttpError ? err : new HttpError(500, 'Ocorreu um erro inesperado. Tente novamente dentro de momentos.');
      if (!(err instanceof HttpError)) {
        // Detalhes só no registo do servidor; ao cliente vai uma mensagem opaca.
        console.error(`[erro] ${ctx.method} ${ctx.path}`, err);
      }
      if (e.status === 405) res.setHeader('Allow', 'GET, HEAD, POST, PUT, DELETE');
      if (isApi || ctx.method !== 'GET') return apiError(ctx, e);
      try {
        if (!ctx.csrf) ensureCsrf(ctx);
        html(ctx, e.status, errorPage(ctx, e.status, e.publicMessage));
      } catch (e2) {
        console.error('[erro] página de erro', e2);
        res.statusCode = e.status; res.setHeader('Content-Type', 'text/plain; charset=utf-8'); res.end(e.publicMessage);
      }
    }
  };
}

