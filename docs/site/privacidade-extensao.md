# Política de privacidade da extensão Analytics Copilot

> Rascunho de conteúdo para a página `/privacidade-extensao` do site. É o mesmo texto
> de `PRIVACY.md`, que continua sendo a fonte: se mudar um, mude o outro.

Última atualização: 2 de dezembro de 2026.

## Resumo

A extensão lê a aba que você compartilha para que **você** copie ou baixe o
resultado. Ela **não envia nada para nenhum servidor**, não guarda nada no seu
computador e não tem analytics.

## O que ela lê, e quando

Só depois de você clicar em **Compartilhar aba**, e só dessa aba:

- o texto e a estrutura da página, os estilos aplicados e os recursos que a
  página já carregou (por exemplo, o logo da marca);
- os eventos do `dataLayer` e as chamadas de medição do Google Analytics 4 feitas
  pela página, **enquanto você grava uma jornada**. Só nomes de evento, nomes de
  campo e tipos. Os valores não são guardados.

A página compartilhada pode conter dados pessoais visíveis. A extensão avisa disso
antes de compartilhar. Endereços saem sem a parte depois do `?`, e e-mails, CPFs e
números longos são mascarados nos dados estruturados.

## O que acontece com esses dados

- **Ficam na memória da extensão** enquanto ela estiver compartilhando. Uma
  jornada gravada some quando o Chrome encerra a extensão.
- **Não são gravados em disco, em cookies ou em armazenamento do navegador.**
- **Não são enviados pela extensão a nenhum servidor**: nem do desenvolvedor, nem
  de terceiros.
- O resultado só sai da extensão quando **você** clica em copiar ou baixar. A
  partir daí, o que você faz com o texto, como colar em uma IA, é decisão sua e
  segue a política do serviço que você usar.

## Ponte opcional

Se você instalar a ponte, a extensão passa a responder, **no mesmo computador**, a
pedidos do aplicativo Analytics Copilot ou do Claude Code, pelo recurso de mensagens nativas
do Chrome. A extensão não envia dados pela internet. Esses programas, porém,
podem enviar o conteúdo a provedores de IA conforme a sua configuração, e isso é
regido pelas políticas deles.

A ponte não autentica quem a chama. Outro programa que rode no seu usuário poderia
pedir a leitura da aba compartilhada. Por isso ela é opcional e só vale enquanto a
aba estiver compartilhada.

## Permissões

| Permissão | Para quê |
|---|---|
| `activeTab` e `scripting` | Ler o conteúdo da aba que você compartilhou. |
| `debugger` | Ler a árvore de acessibilidade, os recursos já carregados e as chamadas de medição da aba compartilhada. O Chrome mostra o aviso de depuração enquanto ela está compartilhada. |
| `nativeMessaging` | Falar com a ponte opcional, no mesmo computador. |

A extensão não pede acesso permanente a nenhum site, não injeta scripts sozinha e
não carrega código de fora do pacote.

## Venda e uso dos dados

Não vendemos, não compartilhamos e não usamos dados para publicidade, nem para
treinar modelos.

## Contato

lucian@metricasboss.com.br

Alterações nesta política serão publicadas neste arquivo.
