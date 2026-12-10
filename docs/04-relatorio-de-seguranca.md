# Fase 06: Relatório de segurança

Data: 10 de Dezembro de 2026
Método: skill VibeSec, em modo de construção (durante o desenvolvimento) e de auditoria (no fim). Na auditoria foram lidas as quatro referências da skill, porque o projecto toca as quatro superfícies:

- autenticação e acesso;
- cliente e navegador;
- servidor e dados;
- URLs e ficheiros.

Para cada ponto de entrada foi seguido o caminho dos dados até ao destino e verificado se a defesa existente bloqueia o ataque. Os pontos de entrada vistos foram as rotas, o webhook, a sessão, as consultas SQL, os ficheiros estáticos, o e-mail e o JavaScript do cliente.

**Conclusão honesta**: não foi encontrada nenhuma vulnerabilidade explorável por verificar. Isto não equivale a dizer que a plataforma é segura. Os controlos abaixo foram verificados com testes automáticos e pedidos manuais. Antes da publicação recomenda-se um teste de intrusão independente, já sobre a infra-estrutura de produção (proxy, TLS, servidor).

## 1. Problemas encontrados e corrigidos na auditoria

| # | Gravidade | Onde | Problema | Correcção | Teste |
|---|---|---|---|---|---|
| 1 | Média | `src/routes/api.ts` (registo) | Registar repetidamente com o e-mail de outra pessoa enviava-lhe um aviso de cada vez. O limite era só por IP, e trocando de IP dava para encher a caixa de correio de terceiros. | Os avisos passaram a ter também um limite por e-mail: no máximo 3 por hora. | `registo repetido com o e-mail de outra pessoa…` |
| 2 | Baixa | `src/http.ts` (`html`) | A página de confirmação de uma encomenda de visitante mostra nome, telefone e morada, e saía com `no-cache` em vez de `no-store`. Num computador partilhado podia ficar guardada em disco. | As páginas `/encomenda`, `/checkout`, `/carrinho`, `/favoritos`, `/conta` e `/admin` usam sempre `no-store`. | `páginas com dados pessoais não ficam em cache…` |
| 3 | Higiene | `public/js/app.js` | Os ícones eram inseridos com `innerHTML` a partir de constantes. Não era explorável, mas era o único destino HTML no cliente. | Os ícones passaram a ser construídos elemento a elemento; não resta nenhum `innerHTML` no JavaScript. | revisão estática (`grep`) |
| 4 | Funcional | `src/views/shop.ts` | A verificação de tipos encontrou uma comparação errada na construção dos links de paginação. | Lógica corrigida. | `npm run typecheck` |

## 2. Controlos verificados

### Autenticação e sessões
- Palavras-passe com scrypt (N=2^15) e sal próprio. Mínimo de 12 caracteres, máximo de 128, todos os caracteres permitidos.
- Sessões aleatórias de 256 bits. Na base de dados guarda-se apenas o hash. Os cookies são `HttpOnly` e `SameSite=Lax`; em produção usam o prefixo `__Host-`, que obriga a `Secure`.
- Cada login cria uma sessão nova, por isso uma sessão imposta por um atacante deixa de servir. O logout apaga a sessão no servidor. *Teste: login cria uma sessão nova…*
- Sem enumeração de contas:
  - o registo, o login e a recuperação dão a mesma resposta, exista ou não a conta;
  - o login calcula um hash fictício quando a conta não existe, para igualar o tempo de resposta.
- Recuperação de palavra-passe:
  - o token tem 256 bits, guarda-se só o hash, dura 30 minutos e é de uso único;
  - um pedido novo invalida os tokens anteriores;
  - redefinir a palavra-passe termina todas as sessões.
- Limites de tentativas:
  - login por IP e por conta;
  - registo e recuperação por IP e por e-mail;
  - encomendas e formulários;
  - limite global da API.
- O papel de administrador é relido da base de dados em cada pedido; despromover tem efeito imediato.

### Autorização
- Todas as consultas de dados do cliente filtram pelo utilizador da sessão (moradas, encomendas, favoritos, perfil).
- Um objecto de outro utilizador dá 404, não 403.
- Encomendas de visitante só são visíveis no navegador que as criou, através de um cookie com um token aleatório de 256 bits por encomenda (as últimas 5).
- Os códigos de encomenda são aleatórios e os identificadores internos são UUID.
- A área `/admin` devolve 404 a quem não é administrador, tanto nas páginas como na API.

### Entrada de dados e base de dados
- Validação no servidor com listas de campos permitidos. Os campos desconhecidos são ignorados: `status`, `userId` e `totalCents` enviados pelo cliente não têm efeito.
- SQL sempre parametrizado:
  - a ordenação é escolhida de uma lista fechada;
  - as listas `IN` são construídas com marcadores `?`;
  - o `LIKE` escapa `%` e `_`.
- Preços e totais são calculados apenas no servidor.
- O stock é retirado com uma actualização condicional atómica, dentro de uma transacção.
- As encomendas são idempotentes. A mesma chave enviada por outra conta dá 409 e nunca devolve a encomenda alheia.
- Os corpos dos pedidos têm limite de tamanho (413) e o JSON é validado.

### Navegador
- A CSP tem nonce por pedido, sem `unsafe-inline` nem `unsafe-eval`. Inclui:
  - `object-src 'none'`;
  - `base-uri 'self'`;
  - `form-action 'self'`;
  - `frame-ancestors 'none'`.
- Outros cabeçalhos:
  - `X-Content-Type-Options: nosniff`;
  - `X-Frame-Options: DENY`;
  - `Referrer-Policy: strict-origin-when-cross-origin`;
  - `Cross-Origin-Opener-Policy`;
  - `Cross-Origin-Resource-Policy`;
  - `Permissions-Policy`;
  - HSTS, em produção.
- CSRF, também no login e no registo, com três defesas:
  - token por cookie e cabeçalho (double submit), comparado em tempo constante;
  - verificação de `Origin`;
  - recusa de `Sec-Fetch-Site: cross-site`.

  Sem token o pedido é recusado.
- Não há CORS: nenhuma origem externa é autorizada.
- O HTML do servidor é escapado por omissão. O cliente usa `textContent` e `createElement`, nunca `innerHTML`, para dados vindos da rede.
- Redireccionamentos após login só aceitam caminhos relativos internos; `//`, `/\` e URLs absolutos são recusados.
- Nenhum segredo chega ao cliente. A API pública não devolve stock, campos internos nem dados pessoais.

### Ficheiros e servidor
- Os ficheiros estáticos são servidos só a partir de `public/`, com verificação por segmentos e recusa de `..`, `\`, bytes nulos. Apenas são servidas as extensões de uma lista fechada, pelo que ficheiros como `.env` ou `.ts` nunca saem.
- Não há envio de ficheiros pelos utilizadores, chamadas a URLs externos (logo sem risco de SSRF), XML, nem execução de comandos a partir de pedidos.
- Erros: o detalhe fica no registo do servidor e o cliente recebe uma mensagem genérica.
- Tempos limite contra ligações lentas: cabeçalhos 15 s, pedido 30 s.

### Pagamentos
- Nenhuma encomenda passa a "paga" sem confirmação verificável: manual no painel, ou webhook assinado.
- O webhook é verificado da seguinte forma:
  - o HMAC-SHA256 é calculado sobre os bytes crus e comparado em tempo constante;
  - o carimbo temporal tem uma janela de 5 minutos;
  - os eventos repetidos são ignorados (deduplicação);
  - o valor pago é comparado com o total da encomenda.

  Sem segredo configurado, o webhook devolve 404 e o método de pagamento fica desactivado.
- Teste: *webhook de pagamento*. Cobre a assinatura errada, o carimbo antigo, o corpo alterado, o valor divergente, o pagamento válido e a repetição.

## 3. Riscos residuais e recomendações

1. **Limites de tentativas em memória**: reiniciam quando o processo arranca e não são partilhados entre processos. Chega para um único processo; para escalar, mover para Redis ou para a base de dados.
2. **E-mail por ligar**: sem fornecedor, em produção não saem e-mails. A recuperação de palavra-passe não funciona até haver um.
3. **Formato do webhook Multicaixa**: implementado segundo o padrão comum (HMAC com carimbo temporal). Tem de ser confirmado com a documentação do fornecedor escolhido antes de activar.
4. **Sem autenticação de dois factores** para administradores. Recomenda-se antes de haver vários gestores, ou restringir `/admin` por IP no proxy.
5. **Infra-estrutura**: TLS, proxy, permissões do servidor, cópias de segurança e registos de acesso ficam fora deste código. Ver o guia de instalação.
6. **Dependências**: zero em execução. As de desenvolvimento (`typescript`, `@types/node`) não chegam a produção.
