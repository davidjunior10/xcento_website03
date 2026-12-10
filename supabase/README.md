# Base de dados no Supabase

Projecto `xcento-aromas` (ref `ixmgmifattlrftpiyyou`), região eu-west-3 (Paris), plano gratuito.

As migrações em `migrations/` foram aplicadas por esta ordem:

1. `0001_xcento_initial_schema.sql`: as 13 tabelas da loja, traduzidas do esquema SQLite. O formato das datas e o significado dos campos não mudam.
2. `0002_xcento_seed_catalog.sql`: categoria «Difusores em varetas» e os 4 produtos (preços a validar pela Xcento).

Segurança: RLS está activo em todas as tabelas e não há políticas. As chaves públicas do Supabase (anon/authenticated) não lêem nem escrevem nada, e só o servidor da loja acede, pela ligação directa à base de dados (`DATABASE_URL`, definida nas variáveis de ambiente da Vercel e nunca no código).

## Ligar a loja

A loja usa o Postgres sempre que a variável `DATABASE_URL` existe. Sem ela usa o SQLite local, que serve para desenvolvimento e testes.

1. No Supabase, abra o projecto e carregue em **Connect**. Escolha **Transaction pooler** e copie a ligação (porta 6543). Substitua `[YOUR-PASSWORD]` pela palavra-passe da base de dados. Se não a tiver, defina uma nova em **Project Settings → Database → Reset database password**.
2. Na Vercel, abra o projecto **xcento-website03** e vá a **Settings → Environment Variables**. Crie `DATABASE_URL` com esse valor, para o ambiente **Production**, e marque-a como **Sensitive**.
3. Faça **Redeploy** do último deploy. Com a variável presente, as encomendas e as contas ficam activas, e o aviso de "só consulta" desaparece.

Notas:
- O SQL da loja é escrito em SQLite e traduzido automaticamente para Postgres: `?` passa a `$n`, `INSERT OR IGNORE` passa a `ON CONFLICT DO NOTHING`, `LIKE` passa a `ILIKE` e `datetime('now')` passa a `public.utc_now_text()`. As 56 instruções usadas pela loja foram validadas no Supabase com `PREPARE`.
- Os limites de tentativas (login, registo) continuam em memória em cada instância da Vercel.
- Para criar uma conta de administração na base de dados de produção, corra localmente `DATABASE_URL=... ADMIN_EMAIL=... npm run create-admin`.
