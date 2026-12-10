# Fase 08: Relatório de conclusão

Data: 10 de Dezembro de 2026
Estado: **pronto para revisão da Xcento. Não publicado.** A publicação depende da autorização explícita da marca e dos pontos da secção 3.

## 1. O que foi feito

| Fase | Resultado | Documento ou local |
|---|---|---|
| 01 Descoberta | Recursos, marca, contactos e Instagram (só a parte pública) analisados | `docs/01-auditoria-e-plano.md` |
| 02 Auditoria e plano | Arquitectura, tecnologia e plano | `docs/01-auditoria-e-plano.md` |
| 03 Preparação visual | Fundo removido dos 4 frascos; imagens uniformes de catálogo (WebP 1200 e 600 px); vídeo reencodado para scroll; poster, fotograma final e imagem editorial extraídos. Originais intactos na pasta-mãe | `public/assets`, `assets-src`, `tools/remove-bg.mjs`, `tools/build-catalog.mjs` |
| 04 Design system | Cores, tipografia (Tenor Sans e Jost, alojadas localmente), espaçamento, componentes, movimento, contraste medido | `docs/DESIGN.md`, `public/css/main.css` |
| 05 Desenvolvimento | Ver a lista abaixo | `src/`, `public/` |
| 06 Segurança | Auditoria VibeSec: 2 problemas corrigidos, 1 correcção de higiene e 1 erro funcional | `docs/04-relatorio-de-seguranca.md` |
| 07 Testes | 19 testes automáticos a passar, tipos sem erros, testes no browser | secção 2 |
| 08 Documentação | Técnica, instalação, segurança e conclusão | `docs/02` a `docs/05` |

O que foi desenvolvido (fase 05):

- Página inicial com o vídeo comandado pelo scroll, com alternativa estática em telemóvel e com movimento reduzido.
- Catálogo com pesquisa, filtro, ordenação e paginação.
- Página de produto.
- Carrinho persistente.
- Checkout adaptado a Angola: províncias e municípios, telefone angolano, localização opcional.
- Pagamentos modulares.
- Área de cliente: registo, entrada, recuperação, perfil, encomendas com estados, moradas e favoritos.
- Painel de gestão.
- Páginas de informação editáveis, com as provisórias assinaladas.

## 2. Verificações efectuadas

### Testes automáticos

- `npm test`: 19/19.
- `npm run typecheck`: sem erros.

### Verificações no browser

**Desktop, 1280×800**

- Todas as páginas respondem 200; rotas inexistentes respondem 404.
- No hero, cada banda fica totalmente visível durante pelo menos 5 passos de scroll de 120 px. Com passos de 360 px nenhuma banda é saltada. O vídeo chega ao fim (13 s) no fim do hero.
- No ritual, soltar cedo faz a luz recuar e manter até ao fim acende os 4 elementos.
- Fluxos completos:
  - newsletter;
  - adicionar ao carrinho;
  - checkout com erro de telefone e depois com sucesso;
  - página da encomenda com as instruções de transferência;
  - entrada como administrador e páginas de gestão.

**Telemóvel, 375×812**

- Hero estático, sem descarregar o vídeo.
- Sem scroll horizontal.
- O menu lateral funciona.

**Consola**

- Sem erros, para além das respostas 422 provocadas de propósito nos testes de validação.

### Contraste

- Todos os pares de texto do design system ficam entre 5,8:1 e 16,8:1.
- As bordas ficam acima de 3:1.
- No hero, o pior fotograma de cada banda, com o scrim, fica entre 5,84:1 e 8,56:1.

### Revisão de texto

- Sem travessões.
- Sem vocabulário promocional exagerado.
- Sem afirmações comerciais inventadas: sem testemunhos, avaliações, "mais vendido" nem escassez.

### Optimização responsiva (Dezembro 2026)

Auditoria e redesenho por dispositivo em 6 resoluções e 2 orientações, sem overflow horizontal. Alvos de toque de 44 px, carrossel da colecção no telemóvel, resumo recolhível no checkout, tabela da administração em fichas e movimento reduzido em ecrãs tácteis e aparelhos modestos. Detalhe em [06-responsividade.md](06-responsividade.md). Testes: 19/19; `tsc --noEmit` sem erros.

## 3. Pendente: precisa da Xcento antes de publicar

### Informação comercial a validar

1. **Preços**:
   - O catálogo usa os valores "antes" dos cartazes:
     - Black Bonsoir: 24.588,60 Kz;
     - Red Hipnoz: 20.843,60 Kz;
     - Black Orkid: 16.028,60 Kz;
     - Cristal Love: 12.840,00 Kz.
   - Os preços Black Friday (23 a 30 de Novembro) não foram activados porque a campanha já terminou.
   - Os preços e as promoções editam-se em `/admin/produtos`.
2. **Notas olfactivas** de cada aroma: não existiam nos recursos. O campo está vazio e não aparece enquanto não for preenchido.
3. **Outros produtos e serviços**: o Instagram indica aromatização de espaços, lojas e quiosques. Nada disto foi inventado; falta a lista real com dados e fotografias.
4. **Páginas provisórias**: Entregas, Devoluções, Privacidade e Termos têm um aviso visível de texto em revisão. Precisam de texto aprovado, idealmente revisto por um jurista. A Lei n.º 22/11 de Protecção de Dados Pessoais aplica-se à privacidade.
5. **Custos e prazos de entrega por província**: configuráveis em `DELIVERY_FEES_JSON`. Até lá ficam "a confirmar pela equipa".
6. **Moradas das lojas e horários**: não foram encontrados nos recursos; a página de contactos usa só os telefones dos cartazes.
7. **Afirmações do Instagram** ("Líderes no mercado", "+10 anos", "+5.000 clientes"): não foram usadas. Só devem entrar com confirmação da marca.

### Integrações que precisam de credenciais

| Integração | Estado | O que falta |
|---|---|---|
| Transferência bancária | Activa | Banco, IBAN e titular (`PAY_BANK_*`) |
| Multicaixa Express / agregador | Estrutura completa, inactiva | Contrato, credenciais e o formato exacto do webhook do fornecedor; teste no sandbox |
| E-mail transaccional | Estrutura pronta; em desenvolvimento grava ficheiros | Fornecedor e credenciais. **Sem isto, em produção, a recuperação de palavra-passe não funciona** |
| Domínio e HTTPS | Por fazer | Domínio, servidor e certificado (ver guia de instalação) |

### Recursos em falta ou fracos

- **Fotografias de Red Hipnoz e Cristal Love**: só existiam nos cartazes. As imagens recortadas a partir deles ficam visivelmente mais suaves do que as de Black Bonsoir e Black Orkid. Recomenda-se fotografar os dois frascos nas mesmas condições (fundo branco, 1126×1397 ou superior).
- **Logótipo vectorial** (SVG ou PDF): foi usada a imagem "Identidade visual.png". Um vector daria nitidez total em ecrãs de alta densidade.
- **Fotografias de ambiente e equipa**, para a página "A Xcento".

## 4. Limitações e problemas encontrados

- **Instagram**: o perfil público mostra apenas o cabeçalho sem sessão; as publicações exigem registo. A protecção não foi contornada.
- **Ambiente**: não havia Python nem serviços de remoção de fundo locais. O recorte foi feito com ffmpeg e um script próprio (`tools/remove-bg.mjs`). O resultado é bom nos frascos fotografados em fundo branco e aceitável nos recortes dos cartazes.
- **Limites de tentativas** guardados em memória (adequado a um único processo). Ver o relatório de segurança.

## 5. Próximas acções recomendadas

1. A Xcento revê o site localmente (`npm run dev`) e valida preços, textos e imagens.
2. Fornecer os dados da secção 3: notas olfactivas, fotografias, IBAN, custos de entrega e textos legais.
3. Escolher e contratar o e-mail transaccional e o fornecedor Multicaixa; ligar ambos em ambiente de testes.
4. Preparar o servidor de produção segundo `docs/03-guia-de-instalacao.md` e pedir um teste de intrusão independente.
5. Publicar apenas com autorização explícita da Xcento.

## 6. Contas e credenciais de teste

- A conta de administração local `admin.local@exemplo.ao` existe apenas na base de dados de desenvolvimento.
- A palavra-passe está em `var/dev-admin.txt`, pasta excluída do controlo de versões.
- Não há credenciais reais no código: `.env.example` tem os segredos vazios.
