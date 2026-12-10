// Fornecedores de pagamento plugáveis.
// Nenhum fornecedor marca uma encomenda como paga sem confirmação verificável:
//  - transferência: confirmação manual pela equipa no painel de administração;
//  - fornecedores online: apenas via webhook com assinatura HMAC verificada.
import { config } from '../config.ts';
import { hmacSha256Hex, safeEqual } from '../security/crypto.ts';

export type PaymentInstructions = { title: string; lines: string[] };

export type WebhookEvent = { eventId: string; orderCode: string; status: 'pago' | 'falhado'; amountCents: number };

export interface PaymentProvider {
  id: string;
  label: string;
  description: string;
  enabled(): boolean;
  /** Instruções mostradas ao cliente depois de criar a encomenda. */
  instructions(order: { code: string; totalCents: number; deliveryPending: boolean }): PaymentInstructions;
  /** Verifica a assinatura sobre os bytes crus. Devolve null se inválida. */
  verifyWebhook?(raw: Buffer, headers: Record<string, string | string[] | undefined>): WebhookEvent | null;
}

const kz = (c: number) => new Intl.NumberFormat('pt-AO', { style: 'currency', currency: 'AOA' }).format(c / 100);

const bankTransfer: PaymentProvider = {
  id: 'transferencia',
  label: 'Transferência bancária',
  description: 'Recebe os dados bancários e a referência da encomenda. A equipa Xcento confirma a recepção do pagamento.',
  enabled: () => config.bankTransfer.enabled,
  instructions({ code, totalCents, deliveryPending }) {
    const b = config.bankTransfer;
    const lines = b.iban
      ? [`Banco: ${b.bankName}`, `Titular: ${b.holder}`, `IBAN: ${b.iban}`, `Descritivo: ${code}`]
      : ['A equipa Xcento envia-lhe os dados bancários por telefone ou WhatsApp.', `Use a referência ${code} no descritivo.`];
    lines.push(deliveryPending
      ? `Valor dos produtos: ${kz(totalCents)}. O custo de entrega é confirmado pela equipa antes do pagamento.`
      : `Valor a transferir: ${kz(totalCents)}.`);
    return { title: 'Pagamento por transferência', lines };
  },
};

// Multicaixa Express / pagamento por referência via agregador (ex.: EMIS, ProxyPay).
// Estrutura preparada; só activa com todas as credenciais. A forma exacta da assinatura
// tem de ser ajustada à especificação do agregador contratado.
const multicaixa: PaymentProvider = {
  id: 'multicaixa',
  label: 'Multicaixa Express',
  description: 'Pagamento no telemóvel através do Multicaixa Express.',
  enabled: () => Boolean(config.multicaixa.apiBaseUrl && config.multicaixa.apiKey && config.multicaixa.webhookSecret),
  instructions({ code }) {
    return { title: 'Multicaixa Express', lines: [`Confirme o pagamento da encomenda ${code} na aplicação Multicaixa Express.`] };
  },
  verifyWebhook(raw, headers) {
    const secret = config.multicaixa.webhookSecret;
    if (!secret) return null; // falha fechada
    const sig = headers['x-signature'];
    const ts = headers['x-timestamp'];
    if (typeof sig !== 'string' || typeof ts !== 'string' || !/^\d{10}$/.test(ts)) return null;
    if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return null; // anti-replay: 5 minutos
    const expected = hmacSha256Hex(secret, Buffer.concat([Buffer.from(ts + '.'), raw]));
    if (!safeEqual(sig, expected)) return null;
    let body: Record<string, unknown>;
    try { body = JSON.parse(raw.toString('utf8')) as Record<string, unknown>; } catch { return null; }
    if (typeof body.id !== 'string' || typeof body.reference !== 'string' || typeof body.amount !== 'number') return null;
    return {
      eventId: body.id,
      orderCode: body.reference,
      status: body.status === 'paid' ? 'pago' : 'falhado',
      amountCents: Math.round(body.amount),
    };
  },
};

const PROVIDERS: PaymentProvider[] = [bankTransfer, multicaixa];

export function enabledProviders(): PaymentProvider[] {
  return PROVIDERS.filter((p) => p.enabled());
}

export function getProvider(id: string): PaymentProvider | undefined {
  return PROVIDERS.find((p) => p.id === id);
}
