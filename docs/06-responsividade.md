# Responsividade e movimento por dispositivo

Este documento regista a auditoria de responsividade e as alterações feitas a seguir.

## Como foi testado

As páginas foram abertas no browser integrado e medidas no próprio DOM. O script de auditoria era temporário e já foi removido. Para cada combinação foram procurados:

- **Overflow horizontal:** `scrollWidth` e elementos fora do viewport.
- **Alvos de toque:** os que têm menos de 44 px.
- **Texto pequeno:** abaixo de 12,5 px.
- **Texto cortado.**

Resoluções e orientações cobertas:

| Viewport | Dispositivo emulado |
|---|---|
| 320 × 568 | telemóvel pequeno, táctil |
| 375 × 812 | telemóvel, táctil |
| 568 × 320 | telemóvel deitado, táctil |
| 768 × 1024 | tablet ao alto |
| 1024 × 768 | tablet deitado / portátil pequeno |
| 1440 × 900 | desktop |

Páginas verificadas: início, loja, produto, carrinho, checkout, conta, favoritos, páginas informativas e administração de produtos.

O resultado: não há overflow horizontal em nenhuma combinação. Os falsos positivos que restam são conhecidos:

- **Nomes dos cartões.** O link `::after` cobre o cartão inteiro, por isso o alvo real é o cartão.
- **Contador do cabeçalho.** Usa 12 px de propósito: é um número num círculo.
- **Etiquetas `sr-only`.** Estão escondidas por design.

## Pontos de quebra

| Largura | O que muda |
|---|---|
| ≥ 1680 | Contentor de 1520 px e título do hero ligeiramente maior. |
| ≤ 1180 | Navegação passa para o menu lateral. |
| ≤ 960 | Checkout numa coluna; resumo recolhível com o total visível no cabeçalho; rodapé em 3 colunas com contactos numa faixa. |
| ≤ 900 | Colecção em 2 colunas desfasadas; produto em 2 colunas iguais com miniaturas por baixo. |
| ≤ 760 | Tabela de produtos da administração em fichas com etiquetas visíveis. |
| ≤ 700 | Produto numa coluna com galeria de ponta a ponta; separadores da conta e filtros numa linha deslizável. |
| ≤ 640 | Rodapé em 2 colunas (Loja / Apoio, Xcento / Contactos). |
| ≤ 600 | Colecção do início em carrossel com encaixe (cartões a 74 %, o seguinte espreita); passos do checkout só até ao actual. |
| ≤ 520 | Linha do carrinho compacta (total à direita, "Retirar" só com ícone). |
| ≤ 480 | Compra do produto: quantidade larga + favorito na 1.ª linha, botão de compra a toda a largura. |
| Cartão ≤ 300 px (container query) | "Adicionar" só com ícone de 44 px, meta em duas linhas. |
| Paisagem com altura ≤ 560 | Cabeçalho de 56 px; hero horizontal (texto à esquerda, frasco à direita); produto com a imagem à altura do ecrã ao lado da informação. |

## Toque e acessibilidade

- Com `pointer: coarse`, todos os controlos têm pelo menos 44 px: links do rodapé, migalhas, quantidades, "Retirar", caixas de verificação, perguntas frequentes e campos da administração.
- O resumo do checkout é um `<details>` real. No desktop fica sempre aberto e não pode ser fechado. Em ecrãs ≤ 960 px começa fechado e mostra o total.
- As etiquetas da administração existem sempre para leitores de ecrã. Passam a ser visíveis quando a tabela se transforma em fichas.

## Movimento em ecrãs tácteis e aparelhos modestos

- **Classe `lite` no `<html>`.** É aplicada com poupança de dados activa, ≤ 4 núcleos ou ≤ 2 GB de memória. Desliga o grão animado do fundo, o desfoque do cabeçalho, o zoom das imagens editoriais e o brilho do botão do ritual.
- **Ecrã táctil ou ≤ 900 px.** O grão animado e o zoom editorial ficam desligados. As revelações sobem 14 px em 0,6 s, em vez do percurso completo.
- **Parallax do início.** Só corre com rato e sem `lite`.
- **Vídeo do hero.** O vídeo avança com o scroll em todos os dispositivos. Ecrãs tácteis e estreitos recebem uma versão de 3,3 MB. Com a poupança de dados activa não é carregado e fica o poster com as legendas. Com `prefers-reduced-motion`, o hero é estático.
- **Hover.** Os efeitos de hover (zoom dos cartões, escala do favorito) só existem em aparelhos com `hover: hover`.
- **`prefers-reduced-motion`.** Continua a ser respeitado como antes.
