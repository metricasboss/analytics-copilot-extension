// Gera as imagens da Chrome Web Store: o popup REAL da extensão e a saída REAL dos coletores,
// sobre uma loja fictícia local. Manual (fora do CI). Uso: SHOTS_OUT=<pasta> node --test --test-force-exit test/live/store-shots.mjs
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { browserTest } from "../browser/harness.mjs";

const OUT = process.env.SHOTS_OUT;
if (!OUT) { console.error("Defina SHOTS_OUT com a pasta de saída."); process.exit(2); }
const EXT = new URL("../../extension/", import.meta.url).pathname;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".png": "image/png" };

const LOJA = (title, body) => `<!doctype html><meta charset="utf-8"><title>${title} | Loja Exemplo</title><meta property="og:site_name" content="Loja Exemplo">
<script>window.google_tag_manager={"GTM-EXEMPLO1":{}};window.dataLayer=window.dataLayer||[];</script>
<style>:root{--primary:#f37341}body{font-family:Georgia,serif;margin:0}h1,h2,button{font-family:"Trebuchet MS",sans-serif}button{background:#f37341;color:#fff;padding:12px 28px;border:0;border-radius:24px;font-size:15px}</style>
<header style="padding:16px 32px;border-bottom:1px solid #eee"><a href="/"><b>Loja Exemplo</b></a><nav style="display:inline-block;margin-left:32px"><a href="/categoria">Cafeteiras</a> · <a href="/categoria">Moedores</a></nav></header>
<main style="padding:32px">${body}</main>`;
const PAGES = {
  "/": LOJA("Início", `<h1>Café em 1 minuto</h1><p>Frete grátis em compras acima de R$ 299.</p><button>Ver cafeteiras</button><script>dataLayer.push({event:"view_promotion",ecommerce:{items:[{item_id:"A1"}]}})</script>`),
  "/categoria": LOJA("Cafeteiras", `<h1>Cafeteiras</h1><button id=b>Cafeteira Compacta</button><script>dataLayer.push({event:"view_item_list",ecommerce:{items:[{item_id:"A1"},{item_id:"A2"}]}});b.onclick=()=>{dataLayer.push({event:"select_item",ecommerce:{items:[{item_id:"A1"}]}});history.pushState({},"","/cafeteira-compacta/p")}</script>`),
  "/cafeteira-compacta/p": LOJA("Cafeteira Compacta", `<h1>Cafeteira Compacta</h1><button id=c>Adicionar ao carrinho</button><script>dataLayer.push({event:"view_item",ecommerce:{currency:"BRL",value:299,items:[{item_id:"A1",item_name:"x"}]}});c.onclick=()=>dataLayer.push({event:"add_to_cart",ecommerce:{currency:"BRL",value:299,items:[{item_id:"A1"}]}})</script>`),
};

const mock = (scene) => `
  window.__copied = null; window.__downloads = [];
  const scene = ${JSON.stringify(scene)};
  window.chrome = { runtime: { async sendMessage(m) { return m.type === "export" ? scene.exportReply : scene.state; } }, tabs: { create() {} } };
  Object.defineProperty(navigator, "clipboard", { value: { async writeText(t) { window.__copied = t; } }, configurable: true });
  URL.createObjectURL = () => "blob:x"; HTMLAnchorElement.prototype.click = function () { window.__downloads.push(this.download); };
`;

browserTest("imagens da loja", 1, async ({ cdp, ev, wait, check, listen }) => {
  // 1) a extensão de verdade, rodando sobre a loja fictícia
  const store = http.createServer((q, s) => { const p = PAGES[q.url.split("?")[0]]; s.writeHead(p ? 200 : 404, { "content-type": "text/html; charset=utf-8" }); s.end(p ?? ""); });
  await new Promise((r) => store.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${store.address().port}`;
  let current = base + "/";
  const listeners = {}; const event = (name) => ({ addListener: (fn) => (listeners[name] = fn) });
  globalThis.chrome = {
    runtime: { id: "ext", lastError: { message: "sem host" }, onMessage: event("message"), connectNative: () => ({ onMessage: { addListener() {} }, onDisconnect: { addListener: (f) => setTimeout(f, 1) }, postMessage() {}, disconnect() {} }) },
    action: { async setBadgeText() {}, async setTitle() {} },
    tabs: { onUpdated: event("u"), async query() { return [{ id: 1, title: "Loja Exemplo", url: current }]; }, async get() { return { id: 1, title: "Loja Exemplo", url: current }; }, async update() {} },
    debugger: { onDetach: event("d"), onEvent: event("e"), async attach() {}, async detach() {}, sendCommand: (_t, method, params) => cdp(method, params) },
    scripting: { async executeScript({ func, args = [] }) { return [{ result: await ev(`(${func})(...${JSON.stringify(args)})`) }]; } },
  };
  listen((method, params) => listeners.e?.({ tabId: 1 }, method, params));
  await cdp("Page.enable"); await cdp("Page.navigate", { url: current }); await wait(1000);
  await import("../../extension/background.js");
  const send = (message) => new Promise((resolve) => listeners.message(message, { id: "ext" }, resolve));
  await send({ type: "share" });
  const design = (await send({ type: "export", kind: "design" })).export.text;
  await send({ type: "record" }); await wait(500);
  const steps = [["ir", base + "/categoria"], ["js", "document.getElementById('b').click()"], ["ir", base + "/cafeteira-compacta/p"], ["js", "document.getElementById('c').click()"]];
  for (const [kind, value] of steps) {
    if (kind === "ir") { current = value; await cdp("Page.navigate", { url: value }); await wait(1300); }
    else { await ev(value); await wait(900); }
    current = await ev("location.href");
  }
  const recorded = (await send({ type: "state" })).saved;
  console.log("GRAVAÇÃO:", JSON.stringify(recorded));
  await send({ type: "finish" });
  const journey = (await send({ type: "export", kind: "journey" })).export.text;
  const json = (await send({ type: "export", kind: "json" })).export.text;
  store.closeAllConnections(); store.close();

  // 2) as cenas: o popup real dentro de um quadro de 1280x800
  const clean = (text) => text.replaceAll(base, "https://www.loja-exemplo.com.br").replaceAll("127.0.0.1", "www.loja-exemplo.com.br");
  const clip = (line) => (line.length > 74 ? line.slice(0, 73) + "…" : line);
  const excerpt = (text, lines) => clean(text).split("\n").slice(0, lines).map(clip).join("\n");
  const journeyPart = clean(journey).split("\n").filter((l) => !/^\s*$/.test(l) && !/^O tempo entre colchetes|^Só nomes, campos/.test(l)).slice(0, 19).map(clip).join("\n");
  const tab = { title: "Cafeteira Compacta | Loja Exemplo", host: "www.loja-exemplo.com.br" };
  const sharing = { bridge: false, bridgeReason: "x", sharing: true, otherTab: null, activity: [], tab, saved: null };
  const scenes = [
    { file: "loja-1-compartilhar", h: "Você escolhe a aba.<br>Só ela é lida.", sub: "Nada é lido antes do seu clique. A extensão não clica nem digita.", state: { ...sharing, sharing: false }, scale: 1.55 },
    { file: "loja-2-design", h: "Copie o design.md e cole na sua IA", sub: "Marca, cores, tipografia, botões e componentes, em Markdown limpo.", code: excerpt(design, 22), state: sharing, click: "Copiar design.md", exportReply: { export: { kind: "design", text: design } } },
    { file: "loja-3-jornada", h: "Grave a jornada de compra", sub: "Eventos do dataLayer e envios ao GA4. Só nomes e tipos, sem valores.", code: journeyPart, state: { ...sharing, saved: { pages: recorded.pages, events: recorded.events, running: true } } },
    { file: "loja-4-json", h: "Ou baixe tudo em JSON", sub: "Marca, plataforma e jornada, sem os textos da página.", code: excerpt(json, 22), state: { ...sharing, saved: { pages: recorded.pages, events: recorded.events, running: false } }, click: "Baixar JSON", exportReply: { export: { kind: "json", text: json, filename: "analytics-copilot-www.loja-exemplo.com.br-2026-12-02.json" } } },
    { file: "loja-5-privacidade", h: "Privacidade em primeiro lugar", bullets: ["Não faz chamadas de rede", "Não guarda nada no seu computador", "Só lê: não clica nem digita", "Endereços sem parâmetros; e-mails e CPFs mascarados"], state: sharing },
  ];
  const sceneHtml = (s, popupUrl) => `<!doctype html><meta charset="utf-8"><style>
    *{box-sizing:border-box;margin:0} body{width:1280px;height:800px;overflow:hidden;background:#f5f5f5;color:#0a0a0a;font-family:-apple-system,"SF Pro Text",system-ui,sans-serif;display:flex}
    .left{flex:1;padding:72px 0 0 80px;display:flex;flex-direction:column;gap:20px;min-width:0}
    h1{font-size:46px;line-height:1.12;font-weight:700;letter-spacing:-.02em;max-width:640px} .sub{font-size:20px;line-height:1.45;color:#555;max-width:600px}
    pre{margin-top:12px;background:#fff;border:1px solid #e5e5e5;border-radius:12px;padding:20px 24px;font:13px/1.55 "SF Mono",ui-monospace,Menlo,monospace;color:#222;width:640px;max-width:100%;overflow:hidden;white-space:pre}
    ul{margin-top:12px;list-style:none;padding:0;display:flex;flex-direction:column;gap:18px;font-size:24px} li::before{content:"✓";display:inline-block;width:34px;color:#00490b;font-weight:700}
    .right{position:absolute;left:760px;top:72px}
    .right img{width:${Math.round(360 * s.scale)}px;border-radius:12px;box-shadow:0 18px 50px rgba(0,0,0,.18),0 0 0 1px rgba(0,0,0,.08)}
  </style><div class="left" style="padding-right:560px"><h1>${s.h}</h1>${s.sub ? `<p class="sub">${s.sub}</p>` : ""}${s.code ? `<pre id="code"></pre>` : ""}${s.bullets ? `<ul>${s.bullets.map((b) => `<li>${b}</li>`).join("")}</ul>` : ""}</div>
  <div class="right"><img src="${popupUrl}" alt="Popup da extensão"></div>
  <script>${s.code ? `document.getElementById("code").textContent = ${JSON.stringify(s.code)};` : ""}</script>`;
  const popupImages = new Map();
  const popupServer = http.createServer((q, s2) => {
    const url = q.url.split("?")[0];
    if (url === "/popup.html") {
      const scene = scenes[Number(new URL(q.url, "http://x").searchParams.get("i"))];
      const html = fs.readFileSync(path.join(EXT, "popup.html"), "utf8").replace('<script src="popup.js"></script>', `<script>${mock({ state: scene.state, exportReply: scene.exportReply })}</script><script src="popup.js"></script>`);
      s2.writeHead(200, { "content-type": "text/html; charset=utf-8" }); return s2.end(html);
    }
    if (url === "/tile") {
      s2.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return s2.end(`<!doctype html><meta charset="utf-8"><style>*{margin:0;box-sizing:border-box}body{width:440px;height:280px;background:#0a0a0a;color:#fff;font-family:-apple-system,system-ui,sans-serif;display:flex;flex-direction:column;justify-content:center;padding:0 36px;gap:14px}img{width:56px;height:56px;border-radius:12px}h1{font-size:30px;line-height:1.1;letter-spacing:-.02em}p{font-size:16px;line-height:1.4;color:#bdbdbd}</style><img src="/icon-128.png" alt=""><h1>Leia a aba certa.<br>Gaste menos tokens.</h1><p>Design e jornada de compra para usar com IA.</p>`);
    }
    if (url === "/cena") { s2.writeHead(200, { "content-type": "text/html; charset=utf-8" }); return s2.end(sceneHtml(scenes[Number(new URL(q.url, "http://x").searchParams.get("i"))], popupImages.get(Number(new URL(q.url, "http://x").searchParams.get("i"))))); }
    const file = path.join(EXT, url.replace(/^\/+/, ""));
    if (!file.startsWith(EXT) || !fs.existsSync(file)) { s2.writeHead(404); return s2.end(); }
    s2.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "text/plain" }); s2.end(fs.readFileSync(file));
  });
  await new Promise((r) => popupServer.listen(0, "127.0.0.1", r));
  const origin = `http://127.0.0.1:${popupServer.address().port}`;
  fs.mkdirSync(OUT, { recursive: true });
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  for (const [i, s] of scenes.entries()) {
    // 1) o popup real, sozinho, em alta resolução
    await cdp("Emulation.setDeviceMetricsOverride", { width: 360, height: 1100, deviceScaleFactor: 3, mobile: false });
    await cdp("Page.navigate", { url: `${origin}/popup.html?i=${i}` }); await wait(700);
    if (s.click) {
      await ev(`[...document.querySelectorAll("button")].find((b) => b.textContent.includes(${JSON.stringify(s.click)}))?.click()`);
      await wait(700);
    }
    const height = Math.ceil(await ev("document.querySelector('main').getBoundingClientRect().bottom")) + 16;
    const popup = await cdp("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: 360, height, scale: 1 } });
    popupImages.set(i, `data:image/png;base64,${popup.data}`);
    s.scale = Math.min(1.3, 690 / height);
    // 2) a cena de 1280x800
    await cdp("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await cdp("Page.navigate", { url: `${origin}/cena?i=${i}` }); await wait(900);
    const shot = await cdp("Page.captureScreenshot", { format: "jpeg", quality: 92, clip: { x: 0, y: 0, width: 1280, height: 800, scale: 1 } });
    fs.writeFileSync(path.join(OUT, `${s.file}.jpg`), Buffer.from(shot.data, "base64"));
    console.log("gerada:", s.file);
  }
  // tile pequeno (opcional na loja): 440x280
  await cdp("Emulation.setDeviceMetricsOverride", { width: 440, height: 280, deviceScaleFactor: 1, mobile: false });
  await cdp("Page.navigate", { url: `${origin}/tile` }); await wait(600);
  const tile = await cdp("Page.captureScreenshot", { format: "jpeg", quality: 92, clip: { x: 0, y: 0, width: 440, height: 280, scale: 1 } });
  fs.writeFileSync(path.join(OUT, "loja-promo-440x280.jpg"), Buffer.from(tile.data, "base64"));
  console.log("gerada: loja-promo-440x280");
  popupServer.closeAllConnections(); popupServer.close();
  check("imagens geradas", true);
});
