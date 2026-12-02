import test from "node:test";
import assert from "node:assert/strict";

// Chrome simulado SEM a ponte instalada: o host nativo não existe.
const tabs = new Map([[1, { id: 1, title: "Loja A", url: "https://a.com/" }]]);
const badges = new Map();
const listeners = {};
const event = (name) => ({ addListener: (fn) => (listeners[name] = fn) });
let hostMissing = true;
globalThis.chrome = {
  runtime: {
    id: "ext",
    lastError: undefined,
    onMessage: event("message"),
    connectNative() {
      const handlers = { message: null, disconnect: null };
      const port = { onMessage: { addListener: (f) => (handlers.message = f) }, onDisconnect: { addListener: (f) => (handlers.disconnect = f) }, postMessage() {}, disconnect() {} };
      setTimeout(() => {
        if (hostMissing) {
          chrome.runtime.lastError = { message: "Specified native messaging host not found." };
          handlers.disconnect();
          chrome.runtime.lastError = undefined;
        } else handlers.message({ type: "ready" });
      }, 5);
      return port;
    },
  },
  action: { async setBadgeText({ text, tabId }) { badges.set(tabId ?? "global", text); }, async setTitle() {} },
  tabs: { onUpdated: event("updated"), async query() { return [tabs.get(1)]; }, async get(id) { return tabs.get(id); }, async update() {} },
  debugger: {
    onDetach: event("detach"), onEvent: event("debuggerEvent"), async attach() {}, async detach() {},
    async sendCommand(target, method) { return method === "Page.addScriptToEvaluateOnNewDocument" ? { identifier: "1" } : {}; },
  },
  scripting: { async executeScript() { return [{}]; } },
};
await import("../extension/background.js");
const send = (message) => new Promise((resolve) => listeners.message(typeof message === "string" ? { type: message } : message, { id: "ext" }, resolve));

test("sem a ponte instalada, o popup ainda deixa compartilhar a aba", async () => {
  const before = await send("state");
  assert.equal(before.connected, undefined, "não existe mais o estado 'desconectado' que trava tudo");
  assert.deepEqual([before.bridge, before.sharing], [false, false]);
  assert.match(before.bridgeReason, /not found/);

  const shared = await send("share");
  assert.equal(shared.error, undefined);
  assert.deepEqual([shared.sharing, shared.bridge], [true, false]);
  assert.equal(badges.get(1), "ON");
});

test("a falha da ponte não desfaz o compartilhamento", async () => {
  await send("state"); // tenta a ponte de novo e falha de novo
  await new Promise((r) => setTimeout(r, 30));
  assert.equal((await send("state")).sharing, true);
  assert.equal(badges.get(1), "ON");
});

test("exportar: só os tipos conhecidos, e a jornada exige uma gravação", async () => {
  assert.match((await send({ type: "export", kind: "tudo" })).error, /desconhecid/);
  assert.match((await send({ type: "export", kind: "journey" })).error, /Nenhuma jornada gravada/);
  assert.match((await send({ type: "export" })).error, /desconhecid/);
});

test("exportar a jornada gravada devolve o relatório, e parar de compartilhar bloqueia o resto", async () => {
  await send("record");
  const out = await send({ type: "export", kind: "journey" });
  assert.equal(out.error, undefined);
  assert.equal(out.export.kind, "journey");
  assert.equal(typeof out.export.text, "string");
  await send("stop");
  assert.match((await send({ type: "export", kind: "design" })).error, /Compartilhe uma aba/);
  assert.match((await send({ type: "export", kind: "json" })).error, /Compartilhe uma aba/);
});
