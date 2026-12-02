# Quanto texto a extensão entrega a menos

Medição de **tamanho em caracteres** do que cada abordagem entrega para a mesma
página. Não é custo em dinheiro nem contagem de tokens de um modelo: como regra
grosseira, 1 token ≈ 4 caracteres, mas isso varia com o idioma e o conteúdo.

Refazer: `BENCH_URLS="https://a.com/,https://b.com/" CI=1 node --test --test-force-exit test/live/bench.mjs`

## Resultado (2 de dezembro de 2026, página inicial, Chrome 158 em macOS)

| Página | HTML bruto | Árvore de acessibilidade completa | Resumo da extensão (`page_snapshot`) | `design.md` | JSON exportado |
|---|---:|---:|---:|---:|---:|
| analyticscopilot.com.br | 538.839 | 305.294 | 5.959 | 13.775 | 1.401 |
| metricasboss.com.br | 476.087 | 746.412 | 18.092 | 19.586 | 3.203 |
| hering.com.br | 1.180.065 | 1.609.387 | 24.007 | 15.405 | 3.748 |

| Razão | Menor | Maior |
|---|---:|---:|
| HTML bruto ÷ `design.md` | 24× | 77× |
| Árvore de acessibilidade ÷ `design.md` | 22× | 105× |
| Árvore de acessibilidade ÷ resumo da extensão | 41× | 67× |

## O que isto NÃO mostra

- **Não compara com o Claude Code nem com qualquer ferramenta específica.** O
  Claude Code pode ler uma página de várias formas (buscar e resumir, rodar um
  script, usar um navegador), e o tamanho do que chega ao modelo depende de qual.
  Não medi nenhuma delas. Por isso não há aqui um "X vezes mais barata que o Claude Code".
- **Não mede qualidade.** Menos texto não é melhor por si. O `design.md` traz cores
  e tipografia **calculadas** a partir dos estilos aplicados, que o HTML cru não traz
  em forma útil.
- **Os conteúdos são diferentes.** O `design.md` é de 1,7 a 3,2 vezes **maior** que o
  texto visível da página: ele inclui o estilo. O comparativo justo é com o que seria
  preciso enviar para obter o mesmo resultado, não com o texto.
- **A jornada de compra** (eventos do dataLayer e do GA4) não tem equivalente de baixo
  custo nas outras abordagens: ler o HTML não mostra o que o site enviou ao analytics.
- **Amostra pequena:** 3 páginas iniciais, uma máquina, um dia. A Magazine Luiza
  bloqueou o Chrome automatizado e ficou de fora. Páginas autenticadas, de produto ou de
  checkout não foram medidas.

## Como dizer isso com honestidade

Algo como: "o design.md tem de 24 a 77 vezes menos texto que o HTML da mesma página
(medido em 3 sites, em dez/2026; método aberto)". Evite "X vezes mais barata" sem
dizer **mais barata que o quê** e **como foi medido**, porque a loja exige que as
informações sejam verdadeiras e sem surpresas.
