# Artifact "design": o design system lido da página

Data: 2026-12-01. Estado: desenho; nada implementado. Telas no Figma, seção
"Artifact design": https://www.figma.com/design/zAXc72OHHyXHJV3lM4Ztpv/?node-id=454-19457
Base estudada: `origin/main` do analytics-copilot em `d147aff`.

## O que a pessoa recebe

"Leia o design desta página" abre no painel, ao lado do chat, um artifact
salvo na empresa, com versões:

- origem: URL (sem query), data, largura da janela, tema e o que ficou de fora;
- cores com amostra, uso (texto, fundo, borda) e frequência; candidatas à cor
  principal marcadas como **palpite**;
- tipografia desenhada com os próprios estilos (com fonte substituta se a
  fonte do site não existir na máquina);
- botões redesenhados a partir dos estilos, com rótulos de exemplo;
- raios, sombras, espaçamentos e variáveis CSS;
- botão para copiar ou baixar o `design.md`.

## Decisão proposta: tipo novo `design`

| | Reusar `html` | Tipo novo `design` |
|---|---|---|
| Mudança no app | pequena | várias camadas e uma migration |
| Quem monta o visual | o modelo escreve o HTML | o app desenha a partir dos dados |
| Tokens | o HTML passa pelo modelo | o modelo não precisa repetir os dados |
| Consistência | varia a cada vez | sempre igual |
| Comparar versões e reusar em testes A/B | difícil | os dados são estruturados |

Recomendação: **tipo novo**. A economia de tokens é esperada, não medida.

## Formato

`body` é JSON com `schema: 1`: `source`, `colors`, `typography`, `buttons`,
`radius`, `shadows`, `spacing`, `variables`, `notes`. É o que `collectDesign`
já produz, mais a origem. O `design.md` passa a ser **derivado** desse JSON
(`formatDesign`).

## Salvamento automático (decidido em 2026-12-01)

Terminou a extração, o design **já é um artifact**. Não há pedido para salvar
nem segunda chamada de ferramenta, e o modelo não reescreve o conteúdo.

1. `extract_design` grava o artifact no mesmo passo (código, não modelo).
2. Ao modelo volta só o resumo, o id e a versão. O JSON completo ele lê com
   `read_artifact` se precisar.
3. No app, o painel abre sozinho e o chat mostra o cartão do artifact.
4. O popup mostra "Design salvo".

Regras propostas, ainda a confirmar:

- **Mesmo site, mesma empresa:** nova versão do mesmo artifact, não um novo.
  A chave é o host. Páginas diferentes do mesmo host viram versões, e a origem
  de cada versão fica registrada.
- **Empresa:** a ativa no app no momento da leitura. Sem empresa ativa, não
  salva e avisa.
- **Uso pelo Claude Code, sem o app:** não há onde salvar o artifact. A
  ferramenta devolve o `design.md` e diz que nada foi salvo. Nunca anunciar
  "salvo" sem ter salvado.
- **Falha ao gravar:** a leitura é devolvida mesmo assim, com o erro.

Salvar é local. Publicar continua sendo uma ação separada, da pessoa.

## Marca, componentes e imagens

Já saem do `extract_design` (heurística, sem modelo):

- **Marca:** nome, logo, cor principal e fontes por função, com evidência.
- **Componentes:** semânticos e blocos repetidos, com partes, estilo da primeira
  ocorrência e seletor. Seletor que não pega exatamente as ocorrências é
  marcado como impreciso.
- **Imagens:** endereço sem query, tamanho, `alt`, primeira dobra. Nada é
  baixado.

Pendente: o artifact não carrega nada remoto, então não há miniaturas.
Mostrá-las exige copiar os arquivos para a máquina (com aviso de direito de uso)
ou liberar carga remota. **A decidir.**

## Edição

### Leitura e correções ficam separadas

`body = { schema, capture, edits }`.

- `capture` é a leitura da página. Ninguém edita.
- `edits` é uma lista de operações sobre itens com ID estável:
  `confirm`, `set`, `rename`, `hide`, `add`, `reset`.
- O que se vê é `capture` com `edits` aplicado. O `design.md` sai disso.
- Nova extração troca o `capture` e **mantém os `edits`**. Edição cujo item
  sumiu fica listada como "sem alvo", nunca é descartada em silêncio.
- Os IDs não podem depender da ordem: cor pelo valor, componente por
  tipo + partes + seletor, imagem pelo endereço. A estabilidade entre leituras
  **não foi testada**.

### Pelo MCP de artifacts

`update_artifact({ id, summary, patch })` passa a aceitar, no tipo `design`, a
lista de operações em `patch` (hoje `patch` só vale para dashboard). Cada
operação é validada por formato; nada de CSS ou HTML livre. `read_artifact`
devolve o resultado resumido, não a captura inteira.

Assim o modelo corrige com poucos tokens ("a cor principal é a outra") sem
reescrever o documento.

### Pela interface

Botão "Editar" no painel; cada campo mostra o estado (detectado, editado,
confirmado) e a evidência. "Salvar" cria uma versão com `author: "user"`. A tela
chama o mesmo aplicador de operações do MCP: uma regra só para os dois.
Conflito: salvar sobre uma versão que não é mais a atual é recusado.

## Pontos do app que mudam

| Onde | Mudança |
|---|---|
| `sidecar/src/artifacts/store.ts` | `ArtifactKind` e `ARTIFACT_KINDS` |
| `sidecar/src/tools/artifacts-mcp-server.ts` | validar o JSON em `prepare`; gravar a partir da extração; anunciar `artifact_saved`; descrição das ferramentas |
| `src-tauri/src/cmd_artifacts/mod.rs` | `KINDS` |
| `src-tauri/src/cmd_opencode_artifacts.rs` | tipos aceitos na marca `artifact_saved` |
| `src-tauri/tests/fixtures/artifacts/` | fixture do contrato Rust x sidecar |
| `supabase/migrations/` | migration nova: o `check (kind in (...))` da 024 |
| `src-next/artifact/ArtifactPanel.tsx` + renderer novo | desenhar o tipo. Hoje o que não é `html` nem `doc` cai no dashboard |
| `src-next/shell/ArtifactList.tsx`, `src-next/chat/MessageRow.tsx` | rótulo do tipo |
| visualizador de artifacts publicados | **não mapeado ainda** |
| skill `artifacts` | quando e como criar |

## Segurança e privacidade

- Valores CSS vêm da página: dado não confiável. O renderer só aplica valores
  validados (cor, número com unidade, lista de fontes), nunca CSS cru, `url()`
  nem HTML. Rótulos entram como texto.
- Nada é carregado do site da loja: sem fontes, imagens ou CSS remotos.
- Publicar usa o mesmo `redactPii` dos outros artifacts. Rótulos de botão podem
  ter nome de pessoa, que o filtro não pega em texto solto.
- Publicar o design de um site de terceiro expõe a identidade visual dele:
  avisar antes de gerar link público.
- A migration precisa estar aplicada antes de uma versão do app que publique
  `design`.

## Dependência que ainda não existe

O app não conhece a ponte. É preciso registrar o servidor MCP no caminho do
Claude e no do OpenCode, e o app registrar o host do Chrome sozinho.

## Fases

1. Ponte devolve o JSON estruturado; renderer isolado, testado com o JSON real.
2. Tipo `design` local no app (sidecar, Rust, painel, lista, skill).
3. Ponte registrada pelo app.
4. Publicação: migration, redação e visualizador.

## Fora desta versão

Comparar versões lado a lado, várias páginas num artifact, gradientes e
hover.
