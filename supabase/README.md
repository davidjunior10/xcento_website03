# Base de dados no Supabase

Projecto `xcento-aromas` (ref `ixmgmifattlrftpiyyou`), região eu-west-3 (Paris), plano gratuito.

As migrações em `migrations/` foram aplicadas por esta ordem:

1. `0001_xcento_initial_schema.sql`: as 13 tabelas da loja, traduzidas do esquema SQLite. O formato das datas e o significado dos campos não mudam.
2. `0002_xcento_seed_catalog.sql`: categoria «Difusores em varetas» e os 4 produtos (preços a validar pela Xcento).

Segurança: RLS está activo em todas as tabelas e não há políticas. As chaves públicas do Supabase (anon/authenticated) não lêem nem escrevem nada, e só o servidor da loja acede, pela ligação directa à base de dados (`DATABASE_URL`, definida nas variáveis de ambiente da Vercel e nunca no código).

Estado: a base de dados existe, com o catálogo. A loja ainda usa SQLite: a ligação ao Supabase é o passo seguinte.
