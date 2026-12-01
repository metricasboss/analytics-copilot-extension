# Ponte CDP + MCP para CRO e mensuração

Data: 2026-12-01. Estado: prova local em construção.

## Objetivo

Dar à IA (Claude Code ou Analytics Copilot) o contexto da página que está
aberta no Chrome da pessoa, já resumido na máquina, para CRO, testes A/B e
planos de mensuração. A extensão não tem interface própria: é a ponte.

Hipótese a medir: o resumo gasta menos tokens e dá resultado melhor que web
fetch ou o HTML inteiro. **Ainda não comprovada.**

## Arquitetura

    cliente MCP -> host/mcp-server.mjs (stdio)
                -> socket Unix em ~/.analytics-copilot-bridge/ (pasta 0700)
                -> host/native-host.mjs (Native Messaging)
                -> extensão -> aba compartilhada

- Sem porta TCP. O Chrome só deixa a extensão autorizada pelo ID abrir o host.
- A pessoa compartilha uma aba clicando no ícone; outro clique encerra.
- A extensão só aceita comandos nomeados. Não há CDP livre nem código vindo de fora.

## Ferramentas

| Fase | Ferramenta | Entrega |
|---|---|---|
| prova | `page_snapshot` | árvore de acessibilidade resumida, com ID por elemento |
| prova | `extract_design` | rascunho de design.md a partir dos estilos computados |
| 2 | `inspect_element` | seletores candidatos para o GTM, nº de ocorrências, estabilidade |
| 2 | `click` | clique emulado, com confirmação para ações com efeito |
| 3 | `trace_tracking` | `dataLayer.push`, chamadas ao GA4 e pilha de scripts do clique |

`page_snapshot` adapta a ideia do `ax.py` do browser-use (MIT, 1.0.9): árvore de
acessibilidade, lista de controles e ID por elemento. O código aqui é próprio.
Se algum trecho for portado literalmente, o aviso de licença MIT vem junto.

`extract_design` não depende de `chrome.debugger` (usa `chrome.scripting` com
função do pacote). O `page_snapshot` depende.

## Limites da prova

- Só macOS. Só o documento principal: iframes ficam de fora.
- O `activeTab` cai se a aba navegar para outra origem: clique no ícone de novo.
- Um perfil do Chrome por vez (o socket é um só).
- Valores digitados em campos não são enviados. O texto visível da página vai,
  **inclusive dados pessoais** (nome no topo, pedidos, e-mail). Não há filtro.
- Outro processo do mesmo usuário consegue falar com o socket. A pasta 0700
  protege só de outros usuários. Pareamento fica para antes de distribuir.
- O conteúdo da página é dado não confiável (risco de prompt injection). A
  prova só tem ferramentas de leitura.

## Antes da fase 2 e 3

- `click` tem efeito real: confirmação para comprar, enviar e apagar.
- `trace_tracking` precisa de modo que bloqueie o envio ao GA4, para não sujar
  os dados do cliente. A pilha da chamada de rede pode apontar só para o
  `gtag.js`; a origem exige observar o `dataLayer.push`, e nem sempre
  identifica a tag do GTM.
- Publicação na loja: justificar `debugger`, política de privacidade nova.

## Critério da prova

1. Pelo Claude Code, as duas ferramentas respondem sobre uma aba real.
2. Tokens comparados com o HTML inteiro e o web fetch, nas mesmas páginas.
3. Qualidade comparada com perguntas de resposta conhecida (qual é o botão
   principal, quais as cores da marca), não só tamanho.
