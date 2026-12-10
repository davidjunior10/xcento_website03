---
name: Xcento Aromas — Digital
source: Identidade visual.png (marca fixada pela Xcento; direcção não sorteada)
---

# Design system — Xcento Aromas

## Tese

**A boutique de noite.** O átrio é vinho e ouro (homepage, hero, editorial): o visitante entra no mundo da marca como numa loja de perfumaria ao fim da tarde. O balcão é iluminado (catálogo, produto, carrinho, checkout, conta): fundo pérola quente onde os frascos dourados e os laços coloridos se lêem com nitidez. A passagem entre os dois mundos é sempre feita pelo vídeo ou por uma faixa vinho, nunca por um corte seco.

Assinatura: **o losango**. Vem do "O" do wordmark e do centro do símbolo. É o indicador de progresso do hero, o marcador do item activo na navegação, o separador entre preço e volume, o estado seleccionado dos filtros e o ponto da barra de foco. Nunca é decorativo sem função.

## Cor

Estratégia: **Committed** no átrio (o vinho ocupa toda a superfície), **Restrained** no balcão (pérola + tinta vinho, ouro em doses raras).

| Token | Valor | Uso |
|---|---|---|
| `--wine-950` | `#1C0407` | Fundo mais profundo (nunca preto puro) |
| `--wine-900` | `#2B060C` | Fundo do átrio, header, footer |
| `--wine-800` | `#46091A` | Superfícies elevadas no escuro, botão primário no claro |
| `--wine-700` | `#6A1024` | Hover do botão primário, linhas activas |
| `--gold-300` | `#EBD3A0` | Texto dourado grande no escuro |
| `--gold-400` | `#D6B36E` | CTA no escuro, losango, foco |
| `--gold-600` | `#A07A36` | Linhas finas douradas no claro (só decoração, nunca texto) |
| `--gold-ink` | `#6E4E16` | Texto dourado sobre pérola (contraste 6,9:1) |
| `--pearl-50` | `#F8F3EF` | Fundo do balcão |
| `--pearl-100` | `#F2EAE4` | Fundo das fotografias de produto, campos |
| `--pearl-200` | `#E5D8CF` | Bordas de campos e divisórias |
| `--ink` | `#2B060C` | Texto principal no claro (15,8:1) |
| `--ink-soft` | `#6B4A4F` | Texto secundário no claro (7,1:1) |
| `--on-dark` | `#F4EAE1` | Texto principal no escuro (15,1:1) |
| `--on-dark-soft` | `#CDB7AC` | Texto secundário no escuro (9,4:1) |
| `--ok` / `--warn` / `--err` | `#2F6B3A` / `#8A5A00` / `#A3122A` | Estados (sempre acompanhados de texto) |

## Tipografia

- **Tenor Sans** (display): capitulares largas com contraste subtil, eco do wordmark XCENTO. Títulos em maiúsculas com `letter-spacing: .08em` até 1,6rem; acima disso, caixa mista com `-0.01em`.
- **Jost** (texto, variável 400–500): geométrica humanista, legível em ecrãs pequenos.
- O "Aromas" caligráfico existe só no logótipo original; não há fonte script no site.
- Escala (rem): 0.8125 · 0.9375 · 1.0625 (corpo) · 1.3125 · 1.75 · 2.5 · clamp(2.75, 6vw, 5.25).
- Medida do texto corrido: 62ch. Números em preços: `font-variant-numeric: tabular-nums`.

## Espaço

Base 4 px. Ritmo de secção: `clamp(5rem, 10vw, 9rem)`. Mais espaço acima de um título do que abaixo. Grelha de 12 colunas, margens `clamp(1.25rem, 4vw, 3.5rem)`, largura máxima 1360 px.

## Componentes

- **Botão primário**: no escuro, ouro `--gold-400` com texto `--wine-950`; no claro, `--wine-800` com texto pérola. Raio 2 px (o frasco é rectilíneo; nada de pílulas). Altura 48 px (≥44 px em toque).
- **Botão secundário**: contorno 1 px na cor do texto, fundo transparente.
- **Cartão de produto**: sem caixa nem sombra. A fotografia em 4:5 sobre pérola é o cartão; por baixo, nome em Tenor Sans, volume, losango, preço. Hover: o frasco sobe 6 px e a luz radial aquece; aparece "Adicionar" na base da fotografia.
- **Campos**: fundo `--pearl-100`, borda inferior 1 px `--ink-soft` (contraste ≥3:1), foco com barra dourada e losango.
- **Etiquetas de estado**: texto + ícone desenhado, nunca só cor.

## Imagem

- Produtos: masters transparentes + versões de catálogo 1200×1500 sobre pérola com luz radial e sombra de contacto, mesma altura visual e linha de base.
- No átrio: frascos transparentes directamente sobre o vinho, com luz dourada suave por trás.
- Vídeo: palco vertical 9:16 no centro do desktop; texto nos dois lados com scrims de dois lados.

## Movimento

- Curvas: `--ease-out: cubic-bezier(.16,1,.3,1)` (entradas), `--ease-io: cubic-bezier(.65,0,.35,1)` (transições).
- Hero: scrub do vídeo por scroll (lerp em rAF que repousa, seeks controlados, Blob). Entradas de texto ligadas ao vídeo: queda (drift-down) enquanto o frasco desce, aproximação (approach-from-depth) quando o frasco chega ao primeiro plano, subida palavra a palavra no repouso final enquanto a névoa sai.
- Secções: revelações por IntersectionObserver com escalonamento de 80 ms; os atrasos são retirados no fim.
- Momento interactivo único: **"Prima para libertar"** — manter premido liberta uma névoa dourada e acende os quatro frascos em sequência.
- `prefers-reduced-motion`: sem vídeo, estados finais imediatos, sem parallax.
