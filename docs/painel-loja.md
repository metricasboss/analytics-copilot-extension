# Ficha do painel da Chrome Web Store

Tudo o que o painel pede, pronto para copiar. Os blocos entre linhas `---` são o texto
exato. Onde aparece `[URL da política]`, preencha com o endereço público da página de
privacidade depois que ela estiver no ar.

## 1. O pacote

Arquivo: `dist/analytics-copilot-bridge-1.0.0.zip` (60 KB, versão 1.0.0).
Para mostrar no Finder: `open -R /Users/lucianfialho/Code/analytics-copilot-extension/dist/analytics-copilot-bridge-1.0.0.zip`

O zip só leva a pasta `extension/`: sem testes, sem a ponte local e sem documentos.
Para refazer: `node scripts/package-extension.mjs`.

## 2. Antes de começar

1. Conta de desenvolvedor da **Métricas Boss** com a **verificação em duas etapas** ativa.
2. Taxa única de cadastro paga (o valor não está nas páginas oficiais que li).
3. Página de privacidade **publicada**, com a URL anotada.
4. E-mail de contato verificado no painel: `lucian@metricasboss.com.br`.

## 3. Aba "Listagem da loja"

**Idioma principal:** Português (Brasil). **Nome:** vem do pacote, `Analytics Copilot`.

**Resumo** (igual ao do manifesto, 122 caracteres; o limite é 132):
---
Lê só a aba que você compartilhar e exporta marca, design e jornada de compra para usar com IA. Conecta ao app (opcional).
---

**Descrição detalhada (1736 caracteres):**
---
Leia a página certa. Gaste menos tokens.

Para quem trabalha com CRO, mensuração e e-commerce e usa IA no dia a dia. Compartilhe uma aba e a extensão entrega à sua IA o que importa: marca, design e jornada de compra, em texto limpo.

Ela não navega sozinha, não clica e não preenche nada. Lê somente a aba que você escolher compartilhar.

O QUE ELA ENTREGA
• Design em Markdown: cores, fontes, botões, menus e textos, lidos dos estilos que a página aplica de verdade.
• Jornada de compra: etapas, eventos do dataLayer e envios ao GA4, com o plano de mensuração de e-commerce. O relatório diz o que foi visto e o que não foi.
• JSON: marca, plataforma e jornada num arquivo só.

COMO USAR
1. Abra o site e clique no ícone.
2. Compartilhe a aba. Antes disso, nada é lido.
3. Copie o design.md, grave a jornada ou baixe o JSON.
4. Cole na sua IA.
5. Pare de compartilhar quando terminar.

VOCÊ NO CONTROLE
• Só a aba que você compartilhar, só depois do clique.
• Sem rede, sem analytics, nada guardado no seu computador.
• Só lê: não clica, não digita, não muda a página.
• Endereços saem sem parâmetros. E-mails, CPFs e números longos são mascarados nos dados estruturados.
• O design.md leva o texto visível da página. Confira antes de colar.
• O Chrome mostra o aviso de depuração enquanto a aba está compartilhada. É a permissão que lê a árvore de acessibilidade, os recursos já carregados e as chamadas de medição.

PONTE OPCIONAL
Usa o aplicativo Analytics Copilot ou o Claude Code? A ponte deixa eles pedirem a leitura da aba compartilhada, no seu computador. Recurso avançado, só macOS por enquanto. Sem a ponte, copiar e baixar funcionam normalmente.

Política de privacidade: [URL da política]
Contato: lucian@metricasboss.com.br
---

**Categoria:** Produtividade (alternativa: Ferramentas para desenvolvedores).

**Imagens** (ordem recomendada):
1. Ícone da loja 128x128: `store/assets/icon-128.png`
2. Captura 1: `store/assets/loja-1-compartilhar.jpg`
3. Captura 2: `store/assets/loja-2-design.jpg`
4. Captura 3: `store/assets/loja-3-jornada.jpg`
5. Captura 4: `store/assets/loja-4-json.jpg`
6. Captura 5: `store/assets/loja-5-privacidade.jpg`
7. Tile promocional pequeno 440x280 (opcional): `store/assets/loja-promo-440x280.jpg`

### Tradução opcional para inglês

**Resumo em inglês** (117 caracteres):
---
Reads only the tab you share and exports brand, design and purchase journey for use with AI. Optional app connection.
---

**Descrição em inglês (1869 caracteres):**
---
Read the right page, spend fewer tokens.

Analytics Copilot reads ONLY the tab you share and hands over, in a clean format, what matters for CRO and measurement:

• Design: brand, colors, typography, buttons, components, menus and text, as Markdown (design.md). Colors and fonts come from the styles actually applied to the page.
• Purchase journey: steps, dataLayer events and GA4 hits, with an e-commerce measurement plan. The report shows what was seen and what was not seen in this browser. Event names, field names and types only, never values.
• JSON: brand, platform and journey in one file, without the page text.

HOW TO USE
1. Open a website and click the extension icon.
2. Click "Compartilhar aba" (Share tab). Nothing is read before that.
3. Copy the design.md, record a journey or download the JSON.
4. Paste it into your AI, or open the file.
5. Click "Parar de compartilhar" (Stop sharing) when you are done.

PRIVACY
• Reads only the tab you share, and only after you click.
• Makes no network requests, stores nothing on your computer and has no analytics.
• The extension only reads: it does not click, type or change the page.
• URLs are exported without query parameters. Emails, national IDs and long numbers are masked in the structured data.
• The design.md includes the visible text of the page (headings, buttons, menus). Review it before pasting into an AI.
• Chrome shows its debugging notice while a tab is shared: that is the permission used to read the accessibility tree, already-loaded resources and measurement calls.

OPTIONAL BRIDGE
If you use the Analytics Copilot app or Claude Code, the bridge lets them request a read of the shared tab, on your own computer. It is an advanced feature, macOS only for now. Without the bridge, copying and downloading work as usual.

Privacy policy: [policy URL]
Contact: lucian@metricasboss.com.br
---

## 4. Aba "Práticas de privacidade"

Os textos desta aba ficam melhores em inglês. As versões em português estão ao lado
para você conferir o sentido.

**Single purpose description:**
---
Read the tab the user chooses to share and export its visual identity, platform and purchase journey, for use with analytics and AI tools.
---
(pt: Ler a aba que o usuário compartilhar e exportar a identidade visual, a plataforma e a jornada de compra dela, para uso com ferramentas de análise e IA.)

**Justificativa de cada permissão** (um campo por permissão):

`activeTab`
---
Access the tab the user chooses to share, only after they click.
---
(pt: Acessar a aba que o usuário escolhe compartilhar, só depois do clique.)

`scripting`
---
Run, in that tab, the fixed functions bundled in the package that read its content and styles.
---
(pt: Executar, nessa aba, as funções fixas do pacote que leem o conteúdo e os estilos.)

`debugger`
---
Read the accessibility tree, already-loaded resources (such as the logo) and measurement calls of the shared tab. Used only on the shared tab and released when sharing stops.
---
(pt: Ler a árvore de acessibilidade, os recursos já carregados (como o logo) e as chamadas de medição da aba compartilhada. Usado apenas na aba compartilhada e liberado ao parar de compartilhar.)

`nativeMessaging`
---
Talk to the optional local bridge (the Analytics Copilot app or Claude Code) on the same computer. It is not used to send data over the internet.
---
(pt: Comunicar com a ponte local opcional (o aplicativo Analytics Copilot ou o Claude Code) no mesmo computador. Não é usado para enviar dados à internet.)

**Remote code:** marque **"No, I am not using remote code"**. Todo o código está no
pacote; não há `eval`, scripts remotos nem `importScripts`, e um teste automatizado vigia isso.

**Data usage (tipos de dado):** a loja lista categorias. Para esta extensão, as que
fazem sentido são as abaixo. **Confira os nomes exatos no painel**, porque não pude
vê-los; na dúvida, declare mais, não menos.
- **Website content**: texto, estrutura e estilos da aba compartilhada.
- **User activity**: eventos e chamadas de medição da aba compartilhada, só enquanto você grava uma jornada.
- **Web history**: os endereços das páginas visitadas durante a gravação, sem parâmetros.
- Não marcar: dados pessoais, saúde, financeiros, autenticação, comunicações pessoais, localização.

**Certificações** (as três afirmações do painel; todas verdadeiras para esta extensão):
- Não vendemos nem transferimos dados a terceiros fora dos usos aprovados.
- Não usamos nem transferimos dados para fins não relacionados à finalidade única.
- Não usamos nem transferimos dados para avaliar crédito ou para empréstimos.

**Privacy policy URL:**
---
[URL da política]
---

## 5. Aba "Distribuição"

- **Visibilidade:** pública.
- **Regiões:** todas (ou só o Brasil, se preferir começar menor).
- **Preço:** a decidir. Este material não afirma gratuidade em lugar nenhum.

## 6. Depois de enviar

- A revisão costuma levar alguns dias, mas pode levar semanas. O `debugger` é uma
  permissão que a documentação oficial relaciona a prazos maiores.
- Com a publicação em estágios, a versão aprovada **fica esperando** até você liberar.
- O **ID de 32 letras** do item aparece no painel. Anote e me passe: ele entra no
  `docs/publicar.md` (segredo `CWS_EXTENSION_ID`) e na instalação da ponte.
- Depois do primeiro envio, crie a tag: `git tag v1.0.0 <commit enviado> && git push origin v1.0.0`.
