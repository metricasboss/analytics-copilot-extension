// Quanto texto cada abordagem entrega para a MESMA página. Manual (fora do CI), com rede.
// Uso: BENCH_URLS="https://a.com/,https://b.com/" node --test --test-force-exit test/live/bench.mjs
// Mede tamanho em caracteres; "tokens" é a estimativa caracteres/4, não a contagem de um modelo.
import { browserTest } from "../browser/harness.mjs";
import { summarizeAxTree } from "../../extension/lib/snapshot.js";
import { readHeadingText } from "../../extension/lib/headings.js";

const urls = (process.env.BENCH_URLS ?? "").split(",").filter(Boolean);
if (!urls.length) { console.error("Defina BENCH_URLS."); process.exit(2); }
const rows = [];

browserTest("comparação de tamanho", 1, async ({ cdp, ev, wait, check, listen }) => {
  const listeners = {}; const event = (name) => ({ addListener: (fn) => (listeners[name] = fn) });
  let current = "about:blank";
  globalThis.chrome = {
    runtime: { id: "ext", lastError: { message: "sem host" }, onMessage: event("message"), connectNative: () => ({ onMessage: { addListener() {} }, onDisconnect: { addListener: (f) => setTimeout(f, 1) }, postMessage() {}, disconnect() {} }) },
    action: { async setBadgeText() {}, async setTitle() {} },
    tabs: { onUpdated: event("u"), async query() { return [{ id: 1, title: "x", url: current }]; }, async get() { return { id: 1, title: "x", url: current }; }, async update() {} },
    debugger: { onDetach: event("d"), onEvent: event("e"), async attach() {}, async detach() {}, sendCommand: (_t, method, params) => cdp(method, params) },
    scripting: { async executeScript({ func, args = [] }) { return [{ result: await ev(`(${func})(...${JSON.stringify(args)})`) }]; } },
  };
  await cdp("Page.enable");
  await import("../../extension/background.js");
  const send = (message) => new Promise((resolve) => listeners.message(message, { id: "ext" }, resolve));
  for (const url of urls) {
    const row = { site: new URL(url).host };
    try {
      current = url; await cdp("Page.navigate", { url }); await wait(9000);
      current = await ev("location.href");
      await send({ type: "share" });
      row.titulo = (await ev("document.title")).slice(0, 40);
      if (/^chrome-error:/.test(current)) throw new Error("a página não carregou (página de erro do Chrome)");
      row.html = await ev("document.documentElement.outerHTML.length");
      row.text = await ev("document.body.innerText.length");
      const { nodes } = await cdp("Accessibility.getFullAXTree");
      row.ax = JSON.stringify(nodes).length;
      row.snapshot = summarizeAxTree(nodes, { pageUrl: current, headingText: await readHeadingText(nodes, cdp) }).length;
      const design = await send({ type: "export", kind: "design" });
      row.design = design.export?.text.length ?? null;
      const json = await send({ type: "export", kind: "json" });
      row.json = json.export?.text.length ?? null;
      await send({ type: "stop" });
    } catch (e) { row.erro = String(e.message ?? e).slice(0, 80); }
    rows.push(row);
    console.log("RESULTADO", JSON.stringify(row));
  }
  check("medido", rows.length === urls.length);
}, { network: true });
