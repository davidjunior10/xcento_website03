# Fase 08: Guia de instalação e configuração

Data: 10 de Dezembro de 2026

## 1. Requisitos

- Node.js 24 ou superior (desenvolvido e testado com 26.13.1). Não é preciso compilador nem outra base de dados.
- Para produção: um servidor Linux com HTTPS à frente (nginx, Caddy ou um serviço equivalente).

## 2. Instalação local

Na pasta `xcento-store`:

```powershell
npm install
```

Instala apenas as ferramentas de desenvolvimento (`typescript`, `@types/node`). A aplicação não tem dependências de execução.

```powershell
npm run dev
```

Abre em `http://localhost:3000` e reinicia sozinho quando um ficheiro muda. Para usar outra porta, defina `PORT` antes de arrancar (`$env:PORT=3100; npm run dev`).

Na primeira execução é criada a base de dados `var/xcento.db`, com o esquema e os quatro difusores dos cartazes.

Em desenvolvimento, os e-mails (registo, recuperação de palavra-passe) não são enviados: ficam em `var/mail-outbox/` como ficheiros de texto.

## 3. Verificações

```powershell
npm test
```

```powershell
npm run typecheck
```

## 4. Criar um administrador

```powershell
npm run create-admin
```

Pede e-mail, nome e palavra-passe (12 a 128 caracteres). Se o e-mail já tiver conta de cliente, essa conta é promovida e as sessões abertas são terminadas. Também aceita `ADMIN_EMAIL`, `ADMIN_NAME` e `ADMIN_PASSWORD` no ambiente.

Para testes locais foi criada a conta `admin.local@exemplo.ao`; a palavra-passe está em `var/dev-admin.txt` (pasta ignorada, só nesta máquina). Não use esta conta em produção.

## 5. Variáveis de ambiente

O ficheiro `.env.example` lista todas, com comentários. Copie-o para `.env` no servidor (nunca para o repositório) ou defina as variáveis no serviço.

| Variável | Obrigatória | Descrição |
|---|---|---|
| `NODE_ENV` | sim, `production` em produção | Activa cookies `__Host-` seguros, HSTS, `upgrade-insecure-requests` e a verificação estrita de Origin |
| `PUBLIC_BASE_URL` | sim em produção | Endereço público com `https://` (links nos e-mails, canonical, Open Graph, verificação de Origin) |
| `PORT`, `HOST` | não | Por omissão `3000` e `127.0.0.1` (só acessível através do proxy) |
| `DATABASE_PATH` | não | Por omissão `var/xcento.db` |
| `TRUST_PROXY` | `1` apenas com proxy à frente | Usa o último endereço de `X-Forwarded-For` como IP do cliente (limites de tentativas) |
| `PAY_BANK_TRANSFER_ENABLED`, `PAY_BANK_NAME`, `PAY_BANK_IBAN`, `PAY_BANK_HOLDER` | recomendadas | Dados bancários mostrados após a encomenda. Sem IBAN, o cliente é informado de que a equipa os envia |
| `MCX_API_BASE_URL`, `MCX_API_KEY`, `MCX_WEBHOOK_SECRET` | não | Multicaixa Express ou agregador. A opção só aparece quando as três existem |
| `DELIVERY_FEES_JSON` | não | Custos por província em cêntimos, por exemplo `{"Luanda":250000}` = 2.500,00 Kz. Províncias sem valor ficam "a confirmar" |
| `SMTP_URL`, `MAIL_FROM` | necessárias em produção | Envio de e-mail (ver secção 7) |

## 6. Pagamentos

- **Transferência bancária**: preencha as variáveis `PAY_BANK_*`. Quando o dinheiro entrar, a equipa marca a encomenda como paga em `/admin`.
- **Multicaixa Express**: depois de contratar o serviço (directamente ou através de um agregador autorizado em Angola):
  1. Preencha `MCX_API_BASE_URL`, `MCX_API_KEY` e `MCX_WEBHOOK_SECRET`.
  2. Registe no fornecedor o endereço `https://<domínio>/api/payments/webhook/multicaixa`.
  3. Confirme o formato da assinatura do fornecedor. A implementação actual espera `x-timestamp` (segundos) e `x-signature` = HMAC-SHA256 em hexadecimal de `"<timestamp>.<corpo cru>"`. Se o fornecedor usar outro formato, ajuste apenas `verifyWebhook` em `src/payments/index.ts`; o resto (anti-replay, deduplicação, verificação do valor) mantém-se.
  4. Teste primeiro no ambiente de testes (sandbox) do fornecedor. Nunca com pagamentos reais.

## 7. E-mail

`src/mail.ts` está preparado para trocar o envio. Em produção, se `SMTP_URL` não estiver definido, as mensagens não saem e é registado um aviso. Ligar um serviço (SMTP do domínio xcento.ao ou um fornecedor transaccional) exige:

1. Credenciais do serviço em `SMTP_URL`.
2. Implementar o envio em `sendMail` com o cliente escolhido (é a única função a alterar).
3. Configurar SPF, DKIM e DMARC no domínio.

## 8. Produção

1. **Servidor**: copie o projecto sem `node_modules`, `var` nem `.env`. Execute com `NODE_ENV=production node server.ts` num gestor de serviços (systemd, pm2), com um utilizador sem privilégios.
2. **HTTPS e proxy**: o Node escuta em `127.0.0.1`; o proxy termina o TLS e encaminha para ele. Exemplo para nginx:

   ```nginx
   server {
     listen 443 ssl http2;
     server_name www.exemplo.ao;
     client_max_body_size 1m;
     location / {
       proxy_pass http://127.0.0.1:3000;
       proxy_set_header Host $host;
       proxy_set_header X-Forwarded-For $remote_addr;
       proxy_set_header X-Forwarded-Proto https;
     }
   }
   ```

   Com proxy defina `TRUST_PROXY=1`. Note que o proxy substitui `X-Forwarded-For` pelo endereço real (`$remote_addr`) em vez de acrescentar ao valor recebido.
3. **Cópias de segurança**: copie `var/xcento.db` diariamente com `sqlite3 var/xcento.db ".backup backup.db"` (ou pare o serviço e copie os ficheiros `.db`, `-wal` e `-shm`). Guarde cópias fora do servidor.
4. **Limites de tentativas**: estão em memória, por processo. Corra um só processo ou, para vários, passe-os para um armazenamento partilhado (Redis ou a própria base de dados).
5. **Antes de publicar**: verifique a lista do relatório de conclusão (`docs/05-relatorio-de-conclusao.md`). Preços, políticas e textos marcados "a validar" precisam de aprovação da Xcento.

## 9. Passagem para PostgreSQL (quando o volume o justificar)

As consultas usam SQL padrão e parâmetros posicionais. A migração implica:

1. Substituir `node:sqlite` por um cliente PostgreSQL em `src/db/index.ts`.
2. Trocar os marcadores `?` por `$1, $2…`, `INSERT OR IGNORE` por `ON CONFLICT DO NOTHING` e `datetime('now')` por `now()`.
3. Manter a actualização condicional de stock (`WHERE stock >= ?`) e as transacções; com PostgreSQL podem passar a assíncronas.
4. Correr `npm test` contra a nova base de dados.

## Publicação na Vercel

O repositório inclui `vercel.json` e `api/index.mjs`:

- **Estáticos e função.** `public/` é servida pela CDN da Vercel. Todos os outros pedidos (páginas e `/api/*`) são reescritos para a função `api/index.mjs`, que carrega a aplicação de `src/`. O Node 24 remove os tipos do TypeScript ao carregar, por isso não há passo de compilação.
- **Base de dados.** Fica em `/tmp/xcento.db` e o catálogo é semeado no arranque de cada instância. Na Vercel, `/tmp` apaga-se e não é partilhado entre instâncias.
- **Modo só de consulta.** Por isso, e enquanto não houver uma base de dados persistente, o site entra em modo só de consulta. Catálogo, produto, carrinho, favoritos e vídeo funcionam normalmente. Encomendas, contas, moradas, newsletter e contactos são recusados com uma mensagem que encaminha para o WhatsApp, e o checkout e as páginas de conta mostram esse aviso. Assim nenhuma encomenda se perde em silêncio.
- **URL pública.** Vem de `VERCEL_PROJECT_PRODUCTION_URL`. Com um domínio próprio, define `PUBLIC_BASE_URL` (por exemplo `https://xcento.ao`) nas variáveis de ambiente do projecto.
- **Ligar encomendas e contas.** É preciso migrar o armazenamento para uma base de dados alojada (por exemplo Turso/libSQL ou Postgres) ou alojar o servidor Node num serviço com disco persistente. Nesse caso o `npm start` funciona tal como está, com `PUBLIC_BASE_URL` e HTTPS.
