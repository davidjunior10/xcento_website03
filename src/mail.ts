// Envio de e-mail. Ainda sem fornecedor contratado:
//  - desenvolvimento: grava a mensagem em var/mail-outbox/ (para testar a recuperação de conta);
//  - produção sem SMTP_URL: não envia e regista apenas um aviso sem conteúdo nem destinatário.
// Integração pendente: ligar um fornecedor (SMTP, Amazon SES, Brevo…) em sendMail().
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { config, ROOT } from './config.ts';

export type Mail = { to: string; subject: string; text: string };

export async function sendMail(m: Mail): Promise<void> {
  if (config.mail.smtpUrl) {
    // TODO(integração): implementar o transporte do fornecedor escolhido.
    console.warn('[mail] SMTP_URL definido mas o transporte ainda não está implementado.');
    return;
  }
  if (config.isProd) {
    console.warn('[mail] Fornecedor de e-mail não configurado; mensagem não enviada.');
    return;
  }
  const dir = join(ROOT, 'var', 'mail-outbox');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${Date.now()}-${randomUUID()}.txt`), `Para: ${m.to}\nAssunto: ${m.subject}\n\n${m.text}\n`, { mode: 0o600 });
}

export const mailConfigured = (): boolean => Boolean(config.mail.smtpUrl);
