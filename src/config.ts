// Configuração a partir de variáveis de ambiente.
// Regra: falhar fechado. Em produção, valores obrigatórios em falta impedem o arranque.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Raiz do projecto (independente do directório de onde o processo é lançado). */
export const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

const env = process.env;
const isProd = env.NODE_ENV === 'production';
// Na Vercel cada pedido corre numa função: o disco só é gravável em /tmp, apaga-se e não é partilhado.
const onVercel = Boolean(env.VERCEL);
const vercelHost = env.VERCEL_PROJECT_PRODUCTION_URL || env.VERCEL_URL || '';

function required(name: string): string {
  const v = env[name];
  if (!v) throw new Error(`Variável de ambiente obrigatória em falta: ${name}`);
  return v;
}

function parseFees(raw: string | undefined): Record<string, number> {
  // DELIVERY_FEES_JSON='{"Luanda":250000,"Benguela":500000}' (valores em cêntimos de Kz)
  if (!raw) return {};
  const parsed = JSON.parse(raw) as Record<string, unknown>;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(parsed)) {
    if (typeof v === 'number' && Number.isInteger(v) && v >= 0) out[k] = v;
  }
  return out;
}

export const config = {
  isProd,
  port: Number(env.PORT ?? 3000),
  host: env.HOST ?? '127.0.0.1',
  // Origem pública (esquema + host). Usada em canonical, Open Graph, sitemap e verificação de Origin.
  publicBaseUrl: (env.PUBLIC_BASE_URL || (vercelHost ? `https://${vercelHost}` : isProd ? required('PUBLIC_BASE_URL') : 'http://localhost:3000')).replace(/\/$/, ''),
  // Postgres (Supabase): a ligação vem só do ambiente, nunca do código.
  databaseUrl: env.DATABASE_URL || undefined,
  databasePath: env.DATABASE_PATH ? resolve(ROOT, env.DATABASE_PATH) : onVercel ? '/tmp/xcento.db' : resolve(ROOT, 'var/xcento.db'),
  onVercel,
  // Sem base de dados persistente, encomendas, contas e mensagens perder-se-iam: ficam desligadas
  // e o site diz-o claramente (nunca apresentar como real o que não fica guardado).
  // Na Vercel sem base de dados persistente, encomendas e contas ficam desligadas (o SQLite em /tmp perde-se).
  readOnlyCommerce: onVercel && !env.DATABASE_URL && env.ALLOW_EPHEMERAL_WRITES !== '1',
  // Só confiar em X-Forwarded-For quando existe um proxy configurado à frente.
  trustProxy: env.TRUST_PROXY === '1' || onVercel,
  // Pagamentos: cada fornecedor só fica activo com a sua configuração completa.
  bankTransfer: {
    enabled: env.PAY_BANK_TRANSFER_ENABLED !== '0',
    bankName: env.PAY_BANK_NAME ?? '',
    iban: env.PAY_BANK_IBAN ?? '',
    holder: env.PAY_BANK_HOLDER ?? '',
  },
  multicaixa: {
    apiBaseUrl: env.MCX_API_BASE_URL ?? '',
    apiKey: env.MCX_API_KEY ?? '',
    webhookSecret: env.MCX_WEBHOOK_SECRET ?? '',
  },
  deliveryFees: parseFees(env.DELIVERY_FEES_JSON),
  mail: {
    // Sem fornecedor configurado: em desenvolvimento escreve em var/mail-outbox; em produção não envia.
    smtpUrl: env.SMTP_URL ?? '',
    from: env.MAIL_FROM ?? 'Xcento Aromas <nao-responder@xcento.ao>',
  },
  contact: {
    phones: ['+244 933 417 939', '+244 933 873 273'],
    whatsapp: '244933417939',
    instagram: 'https://www.instagram.com/xcento.ao/',
  },
} as const;

export type Config = typeof config;
