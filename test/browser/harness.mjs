// Abre um Chrome headless, com perfil vazio e SEM rede externa, e entrega um
// canal CDP. CHROME_BIN aponta o executável; senão, usa o caminho usual.
// Rodar: node --test --test-force-exit test/browser/*.browser.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

const CHROME = process.env.CHROME_BIN ??
  (process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "google-chrome");

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function launch({ network }) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "ac-chrome-"));
  const flags = [
    "--headless=new", `--user-data-dir=${profile}`, "--remote-debugging-port=0", "--remote-debugging-address=127.0.0.1",
    "--no-first-run", "--no-default-browser-check", "--use-mock-keychain", "--window-size=1280,900",
    // Determinismo: nada fora da máquina é resolvido (salvo no teste manual).
    ...(network ? [] : ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"]),
    // No runner Linux o sandbox do Chrome não sobe. Só sem sandbox no CI, e
    // nunca com a rede aberta: lá só carregam as páginas locais dos testes.
    ...(!network && process.env.CI && process.platform === "linux" ? ["--no-sandbox"] : []),
    "about:blank",
  ];
  // detached: grupo próprio, para encerrar também os processos filhos.
  const chrome = spawn(CHROME, flags, { stdio: "ignore", detached: true });
  const exited = new Promise((r) => chrome.on("exit", r));
  const close = async () => {
    const signal = (name) => { try { process.kill(-chrome.pid, name); } catch { /* já saiu */ } };
    signal("SIGTERM");
    await Promise.race([exited, wait(5000)]);
    signal("SIGKILL");
    await wait(300);
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  };
  const portFile = path.join(profile, "DevToolsActivePort");
  for (const end = Date.now() + 30_000; Date.now() < end; await wait(100)) {
    if (fs.existsSync(portFile)) {
      const port = fs.readFileSync(portFile, "utf8").split("\n")[0];
      if (port) return { port, close };
    }
  }
  await close();
  throw new Error(`o Chrome não subiu (${CHROME})`);
}

// expected: quantidade de verificações. Um teste que não verifica nada reprova.
export function browserTest(name, expected, body, { network = false } = {}) {
  test(name, { timeout: 90_000 }, async () => {
    const { port, close } = await launch({ network });
    let ws;
    try {
      const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json();
      ws = new WebSocket(target.webSocketDebuggerUrl);
      await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
      let next = 0;
      let listener = () => {};
      const waiting = new Map();
      ws.onmessage = (event) => {
        const message = JSON.parse(event.data);
        if (message.id) waiting.get(message.id)?.(message);
        else listener(message.method, message.params);
      };
      const cdp = (method, params = {}) =>
        new Promise((resolve, reject) => {
          const id = ++next;
          waiting.set(id, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result)));
          ws.send(JSON.stringify({ id, method, params }));
        });
      const ev = async (expression) => {
        const r = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception.description);
        return r.result.value;
      };
      const results = [];
      await body({ cdp, ev, wait, listen: (fn) => (listener = fn), check: (label, ok) => results.push({ label, ok: Boolean(ok) }) });
      assert.deepEqual(results.filter((r) => !r.ok).map((r) => r.label), [], "verificações reprovadas");
      assert.equal(results.length, expected, "quantidade de verificações mudou");
    } finally {
      ws?.close();
      await close();
    }
  });
}
