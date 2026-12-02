// A exportação manual de ponta a ponta no background, com os coletores reais rodando num Chrome de verdade.
import http from "node:http";
import { browserTest } from "./harness.mjs";
import { collectDesign } from "../../extension/lib/design.js";
import { collectBrand } from "../../extension/lib/brand.js";
import { collectStack, globalNames } from "../../extension/lib/stack.js";
import { collectComponents } from "../../extension/lib/components.js";
import { collectImages } from "../../extension/lib/images.js";
import { collectMenus } from "../../extension/lib/menus.js";
import { collectCopy } from "../../extension/lib/copy.js";

browserTest("exportação manual: design.md e JSON sem copy, menus nem endereços de página", 7, async ({ cdp, ev, wait, check }) => {
  const page = `<!doctype html><meta charset="utf-8"><meta property="og:site_name" content="Loja Exemplo"><title>Loja Exemplo | Início</title>
    <style>:root{--primary:#f37341}button{background:#f37341;color:#fff;padding:12px 24px;border:0}</style>
    <header><a href="/"><b>Loja Exemplo</b></a><nav><a href="/menu-secreto?token=abc123">Menu Secreto Feminino</a></nav></header>
    <h1>Frete grátis em compras acima de R$ 299</h1><p>Fale com ana@example.com</p>
    <button>Comprar agora</button><a href="/pedido/987654321?cpf=1">Rastrear pedido</a>
    <script>window.google_tag_manager={"GTM-TESTE12":{}}</script>`;
  const server = http.createServer((q, s) => { s.writeHead(200, { "content-type": "text/html; charset=utf-8" }); s.end(page); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  await cdp("Page.enable"); await cdp("Page.navigate", { url: base + "/produto/camiseta-123456789?token=segredo" }); await wait(1200);

  // dados reais dos coletores, entregues ao background pelo chrome.scripting simulado
  const real = new Map([
    [collectDesign, await ev(`(${collectDesign})()`)], [collectBrand, await ev(`(${collectBrand})()`)],
    [collectStack, await ev(`(${collectStack})(${JSON.stringify(globalNames())})`)], [collectComponents, await ev(`(${collectComponents})()`)],
    [collectImages, await ev(`(${collectImages})()`)], [collectMenus, await ev(`(${collectMenus})()`)], [collectCopy, await ev(`(${collectCopy})()`)],
  ]);
  const tabs = new Map([[1, { id: 1, title: "Loja Exemplo", url: `${base}/produto/camiseta-123456789?token=segredo` }]]);
  const listeners = {}; const event = (name) => ({ addListener: (fn) => (listeners[name] = fn) });
  globalThis.chrome = {
    runtime: { id: "ext", lastError: { message: "host não instalado" }, onMessage: event("message"),
      connectNative() { const p = { onMessage: { addListener() {} }, onDisconnect: { addListener: (f) => setTimeout(f, 1) }, postMessage() {}, disconnect() {} }; return p; } },
    action: { async setBadgeText() {}, async setTitle() {} },
    tabs: { onUpdated: event("u"), async query() { return [tabs.get(1)]; }, async get(id) { return tabs.get(id); }, async update() {} },
    debugger: { onDetach: event("d"), onEvent: event("e"), async attach() {}, async detach() {}, async sendCommand(t, m) { return m === "Page.addScriptToEvaluateOnNewDocument" ? { identifier: "1" } : {}; } },
    scripting: { async executeScript({ func }) { return [{ result: real.get(func) }]; } },
  };
  await import("../../extension/background.js");
  const send = (message) => new Promise((resolve) => listeners.message(message, { id: "ext" }, resolve));
  await send({ type: "share" });

  const design = await send({ type: "export", kind: "design" });
  check("design.md sai com a marca e a cor", !design.error && /Loja Exemplo/.test(design.export.text) && /#F37341/i.test(design.export.text));

  const json = await send({ type: "export", kind: "json" });
  const data = JSON.parse(json.export.text);
  check("o JSON traz protocolo, origem e a marca", data.format === "analytics-copilot-export" && data.overview.kind === "overview" && data.overview.brand.label.value === "Loja Exemplo");
  check("nome de arquivo com o servidor e a data", /^analytics-copilot-127\.0\.0\.1-\d{4}-\d{2}-\d{2}\.json$/.test(json.export.filename));
  const out = json.export.text;
  check("o JSON não leva copy, menu, rótulo de botão nem e-mail da página", !/Frete grátis|Menu Secreto|Comprar agora|Rastrear pedido|ana@example/.test(out));
  check("nenhum endereço de página com identificador ou query", !/camiseta|123456789|987654321|token|segredo|abc123|cpf=/.test(out));
  check("sem jornada gravada, o JSON não tem a seção", !("journey" in data));
  // contraponto: o design.md é para leitura humana e traz o texto da página, por isso o popup avisa
  check("o design.md é o texto completo (o aviso do popup se justifica)", /Frete grátis|Comprar agora|Menu Secreto/.test(design.export.text));
  server.closeAllConnections(); server.close();
});
