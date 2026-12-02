import test from "node:test";
import assert from "node:assert/strict";

// Chrome simulado, só com o que o background usa.
const tabs = new Map([
  [1, { id: 1, title: "Loja A", url: "https://a.com/" }],
  [2, { id: 2, title: "Loja B", url: "https://b.com/" }],
]);
let active = 1;
const badges = new Map(); // tabId (ou "global") -> texto
const focused = [];
const listeners = {};
const event = (name) => ({ addListener: (fn) => (listeners[name] = fn) });
globalThis.chrome = {
  runtime: {
    id: "ext",
    onMessage: event("message"),
    connectNative() {
      const port = { onMessage: event("native"), onDisconnect: event("disconnect"), postMessage() {}, disconnect() {} };
      setTimeout(() => listeners.native({ type: "ready" }), 5);
      return port;
    },
  },
  action: {
    async setBadgeText({ text, tabId }) { badges.set(tabId ?? "global", text); },
    async setTitle() {},
  },
  tabs: {
    onUpdated: event("updated"),
    async query() { return [tabs.get(active)]; },
    async get(id) { return tabs.get(id); },
    async update(id, change) { if (change.active) { active = id; focused.push(id); } },
  },
  debugger: {
    onDetach: event("detach"), onEvent: event("debuggerEvent"),
    async attach() {}, async detach() {},
    async sendCommand(target, method) { return method === "Page.addScriptToEvaluateOnNewDocument" ? { identifier: "1" } : {}; },
  },
  scripting: { async executeScript() { return [{}]; } },
};
await import("../extension/background.js");
const send = (type) => new Promise((resolve) => listeners.message({ type }, { id: "ext" }, resolve));
const shown = () => [...badges].filter(([, text]) => text).map(([tab, text]) => `${tab}:${text}`);

test("selo e estado são da aba compartilhada, e outra aba é avisada", async () => {
  await send("share");
  assert.deepEqual(shown(), ["1:ON"], "o selo não pode ser global");
  assert.equal((await send("state")).otherTab, null);

  await send("record");
  assert.deepEqual(shown(), ["1:REC"]);

  active = 2;
  const elsewhere = await send("state");
  assert.equal(elsewhere.tab.host, "a.com");
  assert.equal(elsewhere.otherTab.host, "b.com");

  await send("focus");
  assert.deepEqual(focused, [1]);

  badges.clear(); // o Chrome zera o selo por aba quando ela navega
  listeners.updated(1, { status: "loading" });
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(shown(), ["1:REC"]);
  listeners.updated(2, { status: "loading" });
  assert.deepEqual(shown(), ["1:REC"]);

  await send("finish");
  assert.deepEqual(shown(), ["1:ON"]);
  await send("stop");
  assert.deepEqual(shown(), []);
});
