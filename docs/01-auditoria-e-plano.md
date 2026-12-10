# Fase 02 — Auditoria e planeamento

Data: 10 de Dezembro de 2026

## 1. Recursos encontrados na pasta

| Recurso | Ficheiro original | Análise |
|---|---|---|
| Identidade visual | `Identidade visual.png` (1293×1216) | Símbolo geométrico de 8 pétalas em losango, wordmark **XCENTO** em capitulares largas com o "O" a conter um losango, assinatura caligráfica **Aromas**. Dourado metálico sobre vinho profundo. |
| Cartaz Black Bonsoir | `911423657_…jpg` (2160×2679) | Difusor em varetas 270 ml. Antes 24.588,60 Kz · Black Friday 21.146,20 Kz (23–30 Nov). |
| Cartaz Black Orkid | `911962146_…jpg` | Difusor em varetas 150 ml. Antes 16.028,60 Kz · Black Friday 13.784,60 Kz. |
| Cartaz Red Hipnoz | `915693366_…jpg` | Difusor em varetas 220 ml. Antes 20.843,60 Kz · Black Friday 17.925,50 Kz. |
| Cartaz Cristal Love | `917583773_…jpg` | Difusor em varetas 130 ml. Antes 12.840,00 Kz · Black Friday 11.042,60 Kz. |
| Foto Black Bonsoir | `file_0000000015948…png` (1126×1397) | Frasco isolado sobre branco, alta qualidade. |
| Foto Black Orkid | `file_00000000366c…png` (1126×1397) | Frasco isolado sobre branco, alta qualidade. |
| Vídeo | `Video scroll.mp4` | 720×1280 vertical (9:16), 13,03 s, 24 fps, 312 fotogramas, H.264 + áudio AAC, 7,2 MB. |
| Skills | `10k-websites-skill.zip`, `impeccable-main.zip`, `VibeSec-Skill-main.zip` | Extraídas para `_skills/` (fora do projecto publicado) e lidas. |

Contactos reais presentes nos cartazes: (+244) 933 417 939 · 933 873 273 · xcento.ao (WhatsApp e Instagram).

## 2. Estado do projecto

Não existia código: início do zero. Ferramentas disponíveis na máquina: Node.js 26.13.1, ffmpeg 9.1 (com libwebp, libaom/svt-av1). Python não está instalado.

## 3. Referência externa (Instagram @xcento.ao)

Acedido o perfil público uma vez. Só o cabeçalho é visível sem sessão; as publicações estão atrás de um ecrã de registo. **Não foi contornado.** Informação pública lida:

- "Líderes no Mercado de aromatização em Angola", "+ de 10 anos de experiência", "+ de 5.000 clientes satisfeitos" (afirmações da própria marca — **não usadas no site** até validação da marca).
- Destaques: Unidades Xcento, Lojas, Eventos, Embaixadores, Soluções, Entregas, Quiosques, Sobre, Aromas.

Conclusão: o catálogo tem pelo menos uma linha de **difusores em varetas** (4 produtos confirmados) e, pelos destaques, serviços de **aromatização de espaços (Soluções)**, pontos de venda físicos (Lojas, Quiosques) e **Entregas**. Nenhum destes foi inventado como produto. A lista do que tem de ser fornecido está em `docs/05-relatorio-de-conclusao.md`.

## 4. Vídeo `scroll video` — análise

Narrativa: o frasco **Black Orkid** desce do topo, rodeado de orquídeas vinho, partículas e fitas de luz dourada; atravessa um fundo de cetim escuro; a tampa levanta e, no fim, uma névoa de perfume é libertada. A curva de movimento (diferença média entre fotogramas) cai de ~11 para ~2 nos últimos 4 s: o final assenta, o que permite usar o último fotograma como composição de repouso.

Decisão (seguindo a 10k-websites): **scroll-driven scrub** com secção fixada (pinning). O vídeo é vertical, por isso no desktop fica como uma coluna central (palco de 9:16) com o texto nos dois lados (variante de scrim de dois lados), e o mundo vinho/dourado da marca preenche o resto do ecrã. Em telemóveis, tablets em retrato e `prefers-reduced-motion`, aplica-se o hero estático desenhado (as cinco condições da skill). Re-codificação: H.264, `-g 8`, CRF 21, sem áudio, `+faststart` → 5,5 MB.

## 5. Identidade visual digital (derivada da marca, não inventada)

- **Cores**: vinho profundo (fundo da identidade) e dourado metálico (logo). Para o catálogo, um "pérola" quente tingido de vinho, para os frascos dourados se destacarem. Detalhe em `docs/DESIGN.md`.
- **Tipografia**: Tenor Sans (capitulares largas, próximas do wordmark) + Jost (texto). O "Aromas" caligráfico vive apenas no logótipo original.
- **Motivo**: o losango do "O" e do símbolo, usado como marcador, separador e estado activo.

## 6. Estrutura do catálogo

| Categoria | Produtos confirmados |
|---|---|
| Difusores em varetas | Black Bonsoir 270 ml · Red Hipnoz 220 ml · Black Orkid 150 ml · Cristal Love 130 ml |

Preços: usam-se os preços "Antes" dos cartazes como preço regular (a campanha Black Friday terminou a 30 de Novembro). **A validar pela marca.** O modelo de dados suporta preço promocional com datas, para futuras campanhas.

## 7. Tecnologia recomendada e justificação

| Camada | Escolha | Porquê |
|---|---|---|
| Servidor | Node.js 26, `node:http`, TypeScript nativo (type stripping) | Zero dependências de execução → superfície de ataque mínima na cadeia de fornecimento (VibeSec), sem passo de build. |
| Base de dados | SQLite nativo (`node:sqlite`) com camada de repositório | Transacções atómicas para stock e encomendas; trocável por PostgreSQL mantendo a interface. |
| Páginas | HTML renderizado no servidor (SEO, Open Graph, JSON-LD) + JavaScript vanilla em módulos | Indexação real das páginas de produto; arquitectura do hero da 10k-websites (vanilla, sem framework). |
| Motion | CSS + JS vanilla (scrub com Blob, lerp em rAF, seeks controlados) | Padrões exactos da 10k-websites; GSAP/Framer não acrescentam nada aqui. |
| Pagamentos | Módulo de fornecedores plugáveis | Transferência bancária (manual) activa; Multicaixa Express / referência preparados mas desactivados até haver credenciais. |
| Desenvolvimento | `typescript` (apenas `tsc --noEmit`) | Verificação de tipos. Nenhuma dependência em produção. |

Next.js foi considerado e rejeitado para esta fase: acrescenta centenas de dependências e um passo de build, sem ganho real para um catálogo de 4 produtos com servidor próprio.

## 8. Arquitectura proposta

```
xcento-store/
  server.ts               arranque HTTP, cabeçalhos de segurança, encaminhamento
  src/config.ts           variáveis de ambiente (falha fechada)
  src/db/                 esquema, migrações, sementes, repositórios
  src/security/           sessões, CSRF, rate limit, hash de palavras-passe, validação
  src/payments/           fornecedores de pagamento (interface + adaptadores)
  src/routes/             páginas (SSR) e API JSON
  src/views/              modelos HTML com escape automático
  public/                 CSS, JS, fontes, imagens e vídeo optimizados
  assets-src/             originais e masters (não publicados)
  tools/                  scripts de processamento de imagem/vídeo, admin
  tests/                  testes funcionais e de segurança (node:test)
  docs/                   relatórios e guias
```

## 9. Plano de desenvolvimento

1. Preparação visual: recortes, uniformização, logótipo, vídeo, fontes. ✔
2. Design system (`docs/DESIGN.md`).
3. Servidor seguro + base de dados + sementes do catálogo.
4. Homepage cinematográfica, catálogo, produto, carrinho, checkout, conta, páginas institucionais, admin de encomendas.
5. Segurança VibeSec em todas as camadas + auditoria.
6. Testes (funcionais, segurança, responsivo, consola) e optimização.
7. Documentação, guia de configuração e relatórios finais.
