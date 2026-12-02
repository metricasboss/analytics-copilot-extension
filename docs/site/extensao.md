# Analytics Copilot

> Rascunho de conteúdo para a página da extensão no site do Analytics Copilot (a extensão e o aplicativo compartilham o nome).
> O link da loja entra depois da publicação: `[link da Chrome Web Store]`.

## Leia a aba certa. Gaste menos tokens.

Extensão do Chrome que lê **só a aba que você compartilhar** e entrega marca,
design e jornada de compra em um formato pronto para colar em uma IA. Feita para
CRO e mensuração.

[Instalar na Chrome Web Store] — `[link a definir]`

## O que você leva

**Design (`design.md`)**: marca, cores, tipografia, botões, componentes, menus e
textos da página, em Markdown limpo. As cores e fontes vêm dos **estilos
aplicados**, não de um palpite sobre o HTML.

**Jornada de compra**: etapas, eventos do `dataLayer` e envios ao GA4, com um plano
de mensuração de e-commerce. O relatório mostra o que **foi visto** e o que **não
foi visto** neste navegador. Só nomes, campos e tipos: **os valores não são
guardados**.

**JSON**: marca, plataforma e jornada em um arquivo, **sem** os textos da página.

## Como usar

1. Abra um site e clique no ícone da extensão.
2. Clique em **Compartilhar aba**. Nada é lido antes disso.
3. Escolha: **Copiar design.md**, **Gravar jornada** ou **Baixar JSON**.
4. Cole na sua IA, ou abra o arquivo.
5. **Parar de compartilhar** quando terminar.

A extensão só lê. Ela não clica, não digita e não altera a página.

## O que ela lê, e o que não lê

- Lê **somente a aba que você compartilhar**, e **somente depois do seu clique**.
- Não tem acesso permanente a nenhum site e não injeta nada sozinha.
- Não faz chamadas de rede, não guarda nada no seu computador e não tem analytics.
- Endereços saem sem a parte depois do `?`. E-mails, CPFs e números longos são
  mascarados nos dados estruturados.
- O `design.md` inclui o texto visível da página (títulos, botões, menus). Confira
  antes de colar em uma IA. O JSON não inclui esses textos.

Detalhes: [Política de privacidade](/privacidade-extensao).

## Quanto texto a menos

Em três sites reais, o `design.md` teve de **24 a 77 vezes menos texto** que o HTML
da mesma página, e de **22 a 105 vezes menos** que a árvore de acessibilidade
completa. Medimos em dezembro de 2026, na página inicial de cada site.

O que isso **não** é: custo em dinheiro, nem comparação com uma ferramenta específica,
nem garantia de qualidade. É tamanho de texto. Os números, o método e o que ele não
prova estão abertos, e dá para refazer a medição.

## Ponte opcional: o aplicativo Analytics Copilot e o Claude Code

Se você usa o aplicativo Analytics Copilot ou o Claude Code, a ponte deixa que eles peçam a
leitura da aba compartilhada, no seu computador, pelo protocolo MCP. É um recurso
avançado, hoje só para macOS. **Sem a ponte, copiar e baixar funcionam normalmente.**

A ponte não autentica quem a chama: outro programa rodando como você poderia pedir a
leitura da aba compartilhada. Por isso ela é opcional e só vale enquanto a aba está
compartilhada.

## Perguntas

**Por que o Chrome avisa que a extensão pode "ler e alterar dados em todos os
sites"?**
Porque ela usa a permissão de depuração do Chrome, que é o que permite ler a árvore
de acessibilidade, os recursos já carregados e as chamadas de medição. Ela só age na
aba que você compartilhar, e o Chrome mostra o aviso de depuração enquanto isso dura.

**Funciona em sites com login?**
Sim, porque ela lê a aba que você já tem aberta, na sua sessão. Isso também significa
que o texto pode conter dados pessoais visíveis. A extensão avisa antes de compartilhar.

**Funciona em outros navegadores ou sistemas?**
A extensão é para o Chrome. A ponte opcional é só para macOS.

**Ela envia meus dados para vocês?**
Não. A extensão não envia nada pela internet. O que você faz com o texto depois de
copiar, como colar em uma IA, segue a política do serviço que você usar.

**Preciso do aplicativo Analytics Copilot?**
Não. A extensão funciona sozinha.

## Contato

lucian@metricasboss.com.br
