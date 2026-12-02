# Chrome Web Store — textos e respostas

Referência para preencher o painel do desenvolvedor. Nada aqui é enviado sozinho.

## Nome
Analytics Copilot Bridge

## Descrição curta (até 132 caracteres)
Lê só a aba que você compartilhar e exporta marca, design e jornada de compra para usar com IA. Conecta ao app (opcional).

## Descrição detalhada (pt-BR)
Leia a página certa, gaste menos tokens.

O Analytics Copilot Bridge lê **somente a aba que você compartilhar** e entrega, em um formato limpo, o que importa para CRO e mensuração:

• Design: marca, cores, tipografia, botões, componentes, menus e textos, em Markdown.
• Jornada de compra: etapas, eventos do dataLayer e envios ao GA4, com um plano de mensuração de e-commerce. Só nomes, campos e tipos, sem valores.
• JSON: marca, plataforma e jornada em um arquivo, sem os textos da página.

Como usar: abra um site, clique no ícone e em "Compartilhar aba". Depois, copie o design.md, grave uma jornada ou baixe o JSON.

Privacidade: a extensão não faz chamadas de rede, não guarda nada no seu computador e não tem analytics. Ela só lê, não clica nem digita. Endereços saem sem parâmetros, e e-mails e CPFs são mascarados.

Opcional: conecte ao Analytics Copilot ou ao Claude Code, no seu computador, para que eles peçam a leitura da aba compartilhada (recurso avançado, só macOS).

## Finalidade única
Ler a aba que o usuário compartilhar e exportar a identidade visual, a plataforma e a jornada de compra dela, para uso com ferramentas de análise e IA.

## Justificativa de cada permissão
- **activeTab**: acessar a aba que o usuário escolhe compartilhar, só depois do clique.
- **scripting**: executar, nessa aba, as funções fixas do pacote que leem o conteúdo e os estilos.
- **debugger**: ler a árvore de acessibilidade, os recursos já carregados (como o logo) e as chamadas de medição da aba compartilhada. Usado apenas na aba compartilhada e liberado ao parar de compartilhar.
- **nativeMessaging**: comunicar com a ponte local opcional (Analytics Copilot ou Claude Code) no mesmo computador. A extensão não usa isso para enviar dados à internet.

## Código remoto
Não. Todo o código está no pacote. Não há `eval`, scripts remotos nem `importScripts`. Um teste automatizado vigia isso.

## Práticas de dados (aba Privacidade)
- **Coleta dados do usuário?** Lê conteúdo do site (texto, estrutura e estilos) da aba compartilhada, somente por ação do usuário, para fins de funcionalidade. Os dados **não são transmitidos para fora do navegador pela extensão**.
- Categorias que podem aparecer na página lida: conteúdo do site e, incidentalmente, informações pessoais visíveis nela. A extensão não as armazena.
- **Venda de dados:** não. **Uso para fins não relacionados à finalidade única:** não. **Uso para crédito ou empréstimo:** não.
- **URL da política de privacidade:** a URL pública do `PRIVACY.md` (a definir).

## Categoria sugerida
Produtividade (ou Ferramentas para desenvolvedores).

## Imagens
Geradas com o popup real e a saída real dos coletores, sobre uma loja fictícia (`SHOTS_OUT=<pasta> node --test --test-force-exit test/live/store-shots.mjs`).

- Capturas de tela, 1280×800, sem moldura, em `store/assets/`:
  1. `loja-1-compartilhar.jpg`: você escolhe a aba, só ela é lida
  2. `loja-2-design.jpg`: copiar o design.md
  3. `loja-3-jornada.jpg`: gravar a jornada de compra
  4. `loja-4-json.jpg`: baixar tudo em JSON
  5. `loja-5-privacidade.jpg`: privacidade
- Tile pequeno 440×280 (opcional): `store/assets/loja-promo-440x280.jpg`.
- Ícone 128×128: `store/assets/icon-128.png`.
- Os arquivos `screenshot-*.jpg` e `promo-440x280.jpg` são montagens da versão anterior e **não devem ser enviados**.

## Antes de enviar
1. Conta de desenvolvedor com verificação em duas etapas e taxa de cadastro.
2. URL pública da política e e-mail de contato definidos.
3. Primeiro envio **manual**, no painel (a API não cria itens novos).
4. Conferir o ID definitivo da extensão e atualizar a instalação da ponte.
