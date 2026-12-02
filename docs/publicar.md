# Publicar novas versões na Chrome Web Store

Automatiza **a partir da segunda versão**. O primeiro envio é manual, no painel:
a API da loja não cria itens novos. Veja os passos em `docs/loja.md`.

## O que o workflow faz

`.github/workflows/publicar-na-loja.yml`, acionado à mão em **Actions > publicar-na-loja > Run workflow**.

1. **empacotar** (sempre): testes, testes no navegador, conferência da versão, zip,
   e uma simulação do envio, sem credenciais e sem rede.
2. **publicar** (só com "enviar" marcado): espera a aprovação do ambiente
   `chrome-web-store`, depois
   - renova o acesso com o token de atualização;
   - consulta a loja e **recusa** se a versão não for maior que a publicada ou a em
     revisão, se já houver revisão em andamento ou se o item tiver sido removido;
   - envia o zip e confere que a loja leu a versão esperada;
   - publica com `STAGED_PUBLISH`: depois de aprovada, a versão **fica esperando** e
     quem libera é uma pessoa, no painel;
   - cria a tag `vX.Y.Z`.

Depois do **primeiro envio manual** (versão 1.0.0), crie a tag à mão para o histórico
ficar certo: `git tag v1.0.0 <commit enviado> && git push origin v1.0.0`.

Para lançar: aumente `version` em `extension/manifest.json`, faça o merge e acione o
workflow. Sem esse aumento, a conferência recusa.

## O que configurar uma vez

**No GitHub**, em Settings > Environments, crie `chrome-web-store` com revisores
obrigatórios. Em Secrets desse ambiente:

| Segredo | De onde vem |
|---|---|
| `CWS_PUBLISHER_ID` | Painel do desenvolvedor > Conta > ID do publicador |
| `CWS_EXTENSION_ID` | ID de 32 letras do item: `blcehnmagdeflelfpehkikdjbfljhbih` (primeiro envio feito pelo painel em 2026-12-02) |
| `CWS_CLIENT_ID` e `CWS_CLIENT_SECRET` | Credencial OAuth (aplicativo da Web) no Google Cloud, com a API da Chrome Web Store ativada |
| `CWS_REFRESH_TOKEN` | Token de atualização, gerado no OAuth 2.0 Playground com o escopo `https://www.googleapis.com/auth/chromewebstore` e as suas próprias credenciais |

A conta precisa ter a **verificação em duas etapas**. Guarde os valores no
1Password e cadastre-os no GitHub de lá; não os coloque em arquivo do repositório.

## Limites e riscos

- **Não foi testado contra a loja real.** Os testes usam uma loja de mentira que segue a
  referência da API V2. A primeira execução de verdade pode revelar diferenças.
  Faça-a primeiro com "enviar" desmarcado, e depois acompanhe o envio.
- O envio do zip segue o **guia** oficial (o zip vai no corpo). A referência da API diz
  que o corpo é vazio, mas o próprio guia afirma que esse trecho da referência está errado.
- A API V1 já foi desligada. O token de atualização antigo, de V1, ainda vale para V2.
- Quem aprova o ambiente no GitHub é quem decide enviar. A loja ainda revisa depois.
- O workflow só foi validado como YAML. Ele **só passa a poder ser acionado** depois de
  chegar à branch padrão do repositório.
