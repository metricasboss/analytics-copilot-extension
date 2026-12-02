# Analytics Copilot

Extensão do Chrome que lê **só a aba que você compartilhar** e exporta marca,
design e jornada de compra em um formato bom para colar em uma IA. Opcionalmente,
conecta ao [aplicativo Analytics Copilot](https://analyticscopilot.com.br/) ou ao Claude Code
no seu computador.

Feita para CRO e mensuração: menos tokens e uma leitura mais limpa do que colar
a página inteira.

## O que ela faz

1. Você abre um site e clica em **Compartilhar aba** no ícone da extensão.
2. Depois escolhe:
   - **Copiar design.md**: marca, cores, tipografia, botões, componentes, menus e
     textos da página, em Markdown.
   - **Gravar jornada** e **Copiar relatório da jornada**: etapas, eventos do
     `dataLayer` e envios ao GA4, com um plano de mensuração de e-commerce. Só
     nomes, campos e tipos de evento, sem os valores.
   - **Baixar JSON**: marca, plataforma e jornada em um arquivo, **sem** os
     textos da página.
3. **Parar de compartilhar** quando terminar.

A extensão só lê. Ela não clica, não digita e não altera a página.

## Privacidade

- Só lê a aba que você compartilhar, e só depois do seu clique.
- Não faz nenhuma chamada de rede, não guarda nada no computador e não tem
  analytics. A jornada fica na memória e some quando o Chrome encerra a extensão.
- Endereços saem sem a parte depois do `?`, e e-mails, CPFs e números longos são
  mascarados.
- O `design.md` inclui o texto visível da página, como títulos, botões e menus.
  Confira antes de colar em uma IA.

Política completa: [PRIVACY.md](PRIVACY.md).

## Ponte opcional

Sem a ponte, copiar e baixar já funcionam. A ponte deixa o **aplicativo Analytics Copilot**
ou o **Claude Code** pedirem a leitura da aba compartilhada diretamente, pelo
protocolo MCP. Ela é um recurso avançado e, hoje, **só macOS**.

1. Instale a extensão e copie o ID dela em `chrome://extensions`.
2. Neste repositório, rode:
   ```
   node host/install.mjs <ID da extensão>
   ```
3. Recarregue a extensão. O popup passa a mostrar "Ponte com o app: conectada".
4. No Claude Code, registre o servidor MCP:
   ```
   claude mcp add copilot-bridge -- node /caminho/para/host/mcp-server.mjs
   ```

O host aceita **um pedido por vez** e só conversa com processos do seu usuário,
mas **não autentica** quem fala com ele. Outro programa rodando como você poderia
pedir a leitura da aba compartilhada. Use a ponte apenas com a aba que você quer
mesmo compartilhar.

## Desenvolvimento

```
node --test --test-force-exit test/*.test.mjs            # testes unitários
node --test --test-force-exit test/browser/*.browser.mjs # testes no Chrome (páginas locais)
node scripts/package-extension.mjs                       # confere e monta o zip em dist/
```

Os testes de navegador usam só páginas locais com dados falsos. Para ver a leitura
em um site real, à mão: `node test/live/site.mjs https://exemplo.com.br`.

Para testar no Chrome: `chrome://extensions` → **Modo do desenvolvedor** →
**Carregar sem compactação** → pasta `extension/`.

## Licença

MIT
