# Fase 08: Documentação técnica

Data: 10 de Dezembro de 2026

## 1. Visão geral

Loja online da Xcento Aromas, renderizada no servidor (SSR) com melhorias progressivas em JavaScript sem framework.

| Camada | Escolha | Porquê |
|---|---|---|
| Servidor | Node.js ≥ 24 (testado em 26.13.1), `node:http` | Zero dependências de execução: nada a actualizar nem a auditar na cadeia de fornecimento. |
| Linguagem | TypeScript executado directamente (type stripping) | Sem passo de compilação. `npm run typecheck` valida os tipos. |
| Base de dados | SQLite via `node:sqlite` (modo WAL, chaves estrangeiras activas) | Um ficheiro, transacções reais, cópias de segurança simples. Caminho de migração para PostgreSQL descrito no guia de instalação. |
| Palavras-passe | `scrypt` (N=2^15, r=8, p=1) com sal por utilizador | Recomendado pela VibeSec; nativo do Node. |
| Frontend | HTML do servidor + módulos ES em `public/js`, CSS único em `public/css/main.css` | Funciona sem JavaScript nas partes essenciais (catálogo, produto, páginas de informação). |

Dependências de desenvolvimento apenas: `typescript` e `@types/node` (verificação de tipos).

## 2. Estrutura

```
server.ts                 arranque, tempos limite HTTP, encerramento limpo
src/config.ts             variáveis de ambiente (validadas no arranque)
src/app.ts                pipeline de cada pedido (cabeçalhos, estáticos, sessão, CSRF, rotas, erros)
src/http.ts               router, leitura de corpo com limites, respostas, ficheiros estáticos, CSP
src/db/index.ts           ligação, esquema e migrações, dados iniciais do catálogo
src/db/catalog.ts         consultas do catálogo (sempre parametrizadas, ordenação por lista fechada)
src/db/orders.ts          criação de encomendas (transacção, stock atómico, idempotência), estados
src/payments/index.ts     fornecedores de pagamento plugáveis (transferência, Multicaixa)
src/security/*            sessões, CSRF, validação, limites de tentativas, utilitários criptográficos
src/routes/pages.ts       páginas HTML
src/routes/api.ts         API JSON
src/views/*               modelos HTML (escape automático via html``)
src/mail.ts               envio de e-mail (em desenvolvimento: ficheiros em var/mail-outbox)
public/                   CSS, JS, fontes, imagens e vídeo servidos tal como estão
tools/                    create-admin.ts, build-catalog.mjs, remove-bg.mjs (preparação de imagens)
assets-src/               ficheiros intermédios da preparação visual (não servidos)
tests/                    testes automáticos (node:test) contra a aplicação real
docs/                     esta documentação
```

## 3. Páginas

| Rota | Conteúdo |
|---|---|
| `/` | Hero com o vídeo comandado pelo scroll, colecção, editorial, ritual (pressionar e manter), newsletter |
| `/loja` | Catálogo: pesquisa (`q`), categoria, ordenação (`ordem`), paginação (`pagina`) |
| `/produto/:slug` | Galeria, preço, disponibilidade, quantidade, adicionar ao carrinho, favoritos |
| `/carrinho`, `/favoritos` | Carrinho e favoritos (guardados no navegador; favoritos sincronizados com a conta) |
| `/checkout` | Dados, morada (província e município de Angola, localização opcional), método de pagamento |
| `/encomenda/:code` | Confirmação e instruções de pagamento (só para o navegador que criou ou para o dono da conta) |
| `/conta/entrar`, `/conta/registo`, `/conta/recuperar`, `/conta/redefinir` | Autenticação |
| `/conta`, `/conta/encomendas[/:code]`, `/conta/moradas` | Área de cliente |
| `/admin`, `/admin/encomendas/:code`, `/admin/produtos`, `/admin/mensagens` | Gestão (apenas papel `admin`; para os restantes devolve 404) |
| `/sobre`, `/contactos`, `/perguntas-frequentes`, `/entregas`, `/devolucoes`, `/privacidade`, `/termos` | Informação (os textos marcados "a validar" precisam de aprovação da Xcento) |
| `/robots.txt`, `/sitemap.xml`, `/site.webmanifest` | SEO e PWA básica |

## 4. API

Todas as rotas que alteram estado exigem o token CSRF no cabeçalho `x-csrf-token` (o cliente lê-o da meta `csrf-token`), com excepção do webhook de pagamentos, que é autenticado por assinatura.

| Método e rota | Função |
|---|---|
| `GET /api/products?q=…` ou `?slugs=a,b` | Pesquisa e listagem (só campos públicos) |
| `POST /api/cart/quote` | Recalcula o carrinho com preços do servidor; devolve problemas (produto inexistente, sem stock) |
| `POST /api/orders` | Cria a encomenda (idempotente por `idempotencyKey`) |
| `POST /api/auth/register · login · logout · forgot · reset` | Autenticação |
| `PUT /api/account/profile · password`, `POST /api/account/addresses`, `DELETE /api/account/addresses/:id` | Perfil, palavra-passe e moradas (sempre filtrados pelo utilizador da sessão) |
| `GET /api/favorites`, `PUT/DELETE /api/favorites/:slug`, `POST /api/favorites/merge` | Favoritos da conta |
| `POST /api/newsletter`, `POST /api/contact` | Formulários públicos (com limites e honeypot) |
| `POST /api/admin/orders/:code/status · delivery`, `PUT /api/admin/products/:id` | Gestão |
| `POST /api/payments/webhook/:provider` | Confirmação de pagamento (HMAC) |

## 5. Encomendas e pagamentos

1. O cliente envia apenas `slug` e `qty` de cada artigo. Preços, promoções e total são sempre calculados no servidor.
2. A criação corre numa transacção: valida produtos activos, reserva stock com `UPDATE … SET stock = stock - ? WHERE stock >= ?` (atómico) e grava a encomenda com o estado `aguarda_pagamento`.
3. O custo de entrega vem de `DELIVERY_FEES_JSON`. Se a província não tiver valor configurado, fica "a confirmar"; a equipa define-o no painel antes do pagamento.
4. Estados: `aguarda_pagamento → pago → em_preparacao → enviada → entregue`, com `cancelada` permitido antes do envio. Transições fora desta ordem são recusadas (409). Cancelar devolve o stock.
5. Pagamentos:
   - **Transferência bancária**: activa por omissão. Mostra os dados bancários configurados; sem IBAN configurado, informa que a equipa os envia. A confirmação é manual no painel.
   - **Multicaixa Express / agregador**: estrutura completa (fornecedor, webhook HMAC com carimbo temporal, deduplicação de eventos, verificação do valor), **inactiva até existirem credenciais**. Não há pagamentos simulados: sem credenciais, a opção não aparece.

## 6. Hero com vídeo comandado pelo scroll

Segue o pipeline da skill 10k-websites:

- O vídeo é carregado em streaming (pedidos por intervalos): o scroll comanda-o assim que chega o primeiro fotograma e o resto descarrega em fundo, com um anel que mostra o progresso. O poster aparece primeiro. Antes era descarregado inteiro para um blob, e com ligações lentas o hero ficava parado durante 10 a 20 s.
- Há três ficheiros. `hero-scrub-lite.mp4` (432×768, só fotogramas-chave, 3,8 MB) vai para aparelhos com 4 núcleos ou menos, ou 2 GB de RAM ou menos. `hero-scrub.mp4` (720×1280, 5,5 MB) vai para ecrãs grandes com boa ligação. `hero-scrub-m.mp4` (540×960, 3,3 MB) vai para os restantes.
- O scroll define um alvo; a posição segue-o com interpolação independente da taxa de fotogramas; as procuras no vídeo são serializadas (nunca mais de uma pendente).
- Quatro capítulos de legenda partilham o mesmo bloco no canto inferior esquerdo (índice 01–04, título, texto de apoio e, no último, os botões). Cada capítulo substitui o anterior no mesmo lugar, com as palavras a subir uma a uma. Tamanhos contidos (título de 22 a 30 px, apoio de 15 px, índice de 12 px); um degradê escurece só o canto do texto e, nos ecrãs ao alto, a base.
- O scrub funciona em todos os dispositivos (desktop, tablet e telemóvel, ao alto ou deitado). A fonte é o ficheiro original `Video scroll.mp4` (cópia em `assets-src/video/scroll-video-original.mp4`).
- Há duas versões do vídeo. Ecrãs tácteis ou com 900 px ou menos recebem `hero-scrub-m.mp4` (540×960, um fotograma-chave a cada 4, 3,3 MB), mais leve e com procuras mais rápidas. Os restantes recebem `hero-scrub.mp4` (720×1280, 5,5 MB).
- Em ecrãs ao alto, o título sobe para o topo e o complemento desce para a base, deixando o frasco no centro, e o hero tem 460vh em vez de 600vh. Em paisagem baixa, o texto fica nas colunas laterais com tamanhos reduzidos.
- Em iOS, o vídeo toca e pausa uma vez, sem som, para o Safari passar a pintar os fotogramas procurados.
- Só com `prefers-reduced-motion` o vídeo não é descarregado e aparece a composição estática com o texto final. Esta condição é avaliada ao vivo (`matchMedia`). Com a poupança de dados activa, fica o poster e as legendas continuam a seguir o scroll.

## 7. Testes

`npm test` arranca a aplicação numa base de dados temporária e corre 19 testes HTTP: cabeçalhos e CSP, traversal, CSRF, injecção na pesquisa e ordenação, preços do servidor, idempotência, stock, enumeração de contas, fixação de sessão, autorização entre clientes, administração, recuperação de palavra-passe, limites de login, webhook (assinatura, carimbo antigo, corpo alterado, valor divergente, repetição), formulários e cache de páginas privadas.

`npm run typecheck` verifica os tipos de todo o código TypeScript.
