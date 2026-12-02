// O popup de verdade, num Chrome isolado, com o `chrome.*` simulado.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { browserTest } from "./harness.mjs";

const EXT = new URL("../../extension/", import.meta.url).pathname;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".png": "image/png" };

function serve() {
  const server = http.createServer((q, s) => {
    const file = path.join(EXT, q.url.split("?")[0].replace(/^\/+/, "") || "popup.html");
    if (!file.startsWith(EXT) || !fs.existsSync(file)) { s.writeHead(404); return s.end(); }
    s.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "text/plain" });
    s.end(fs.readFileSync(file));
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

// Instala o chrome.* falso antes de o popup rodar.
const mock = (scene) => `
  window.__sent = []; window.__copied = null; window.__downloads = []; window.__clipFail = false; window.__opened = [];
  const scene = ${JSON.stringify(scene)};
  window.chrome = {
    runtime: { async sendMessage(message) { window.__sent.push(message); return message.type === "export" ? scene.exportReply : scene.state; } },
    tabs: { create(options) { window.__opened.push(options.url); } },
  };
  Object.defineProperty(navigator, "clipboard", { value: { async writeText(text) { if (window.__clipFail) throw new Error("NotAllowedError"); window.__copied = text; } }, configurable: true });
  URL.createObjectURL = (blob) => "blob:fake/" + blob.type;
  HTMLAnchorElement.prototype.click = function () { window.__downloads.push({ name: this.download, href: this.href }); };
`;

const tab = { title: "Loja Exemplo", host: "loja.exemplo.test" };
const base = { bridge: false, bridgeReason: "Specified native messaging host not found.", sharing: false, tab, saved: null };
const sharing = { ...base, sharing: true, otherTab: null, activity: [] };

browserTest("popup: funciona sem a ponte instalada", 10, async ({ cdp, ev, wait, check }) => {
  const server = await serve();
  const url = `http://127.0.0.1:${server.address().port}/popup.html`;
  let installed = null;
  const open = async (scene) => {
    if (installed) await cdp("Page.removeScriptToEvaluateOnNewDocument", { identifier: installed });
    installed = (await cdp("Page.addScriptToEvaluateOnNewDocument", { source: mock(scene) })).identifier;
    await cdp("Page.navigate", { url }); await wait(500);
  };
  const text = () => ev("document.getElementById('root').textContent");
  const buttons = () => ev("JSON.stringify([...document.querySelectorAll('button')].map((b) => b.textContent.trim()))").then(JSON.parse);
  const click = async (label) => { await ev(`[...document.querySelectorAll('button')].find((b) => b.textContent.includes(${JSON.stringify(label)}))?.click()`); await wait(300); };
  await cdp("Page.enable");

  await open({ state: base });
  let t = await text(), b = await buttons();
  check("sem ponte, oferece compartilhar e não trava em 'conectar ao app'", b.includes("Compartilhar aba") && !/Falta conectar/.test(t));
  check("avisa que a ponte é opcional e como conectar", /não instalada/.test(t) && /opcional/.test(t) && b.some((x) => /Como conectar/.test(x)));
  await click("Como conectar");
  check("'Como conectar' abre a explicação no GitHub", (await ev("window.__opened")).length === 1 && /github\.com\/metricasboss\/analytics-copilot-extension/.test((await ev("window.__opened"))[0]));

  await open({ state: sharing, exportReply: { export: { kind: "design", text: "# design.md\n- cor #F37341" } } });
  t = await text(); b = await buttons();
  check("compartilhando sem ponte: botões de exportar, sem falar de agente", b.includes("Copiar design.md") && b.includes("Baixar JSON") && !/agente/i.test(t) && !b.some((x) => /jornada/.test(x) && /Copiar/.test(x)));
  await click("Copiar design.md");
  check("copia o design.md e confirma", (await ev("window.__sent")).some((m) => m.type === "export" && m.kind === "design") && (await ev("window.__copied")) === "# design.md\n- cor #F37341" && /copiado/i.test(await text()));

  await ev("window.__clipFail = true; window.__copied = null");
  await click("Copiar design.md");
  b = await buttons();
  check("se o navegador recusar a cópia, mostra 'Copiar' e copia no clique", b.includes("Copiar") && (await ev("window.__copied")) === null);
  await ev("window.__clipFail = false");
  await click("Copiar");
  check("o segundo clique copia", (await ev("window.__copied")) === "# design.md\n- cor #F37341");

  await open({ state: { ...sharing, saved: { pages: 3, events: 9, running: false } }, exportReply: { export: { kind: "json", text: "{\"a\":1}", filename: "analytics-copilot-loja.exemplo.test-2026-12-02.json" } } });
  check("com jornada gravada, oferece o relatório", (await buttons()).includes("Copiar relatório da jornada"));
  await click("Baixar JSON");
  const downloads = await ev("window.__downloads");
  check("baixa o JSON com o nome vindo da extensão", downloads.length === 1 && downloads[0].name === "analytics-copilot-loja.exemplo.test-2026-12-02.json" && /application\/json/.test(downloads[0].href));

  const attack = "<img src=x onerror=alert(1)>";
  await open({ state: { ...sharing, tab: { title: attack, host: "x.test" } }, exportReply: { error: attack } });
  await click("Copiar design.md");
  check("título e erro vindos da página aparecem como texto, nunca como HTML", (await ev("document.querySelector('img[src=x]')")) === null && (await text()).includes(attack));
  server.closeAllConnections(); server.close();
});
