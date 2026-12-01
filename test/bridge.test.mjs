import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { summarizeAxTree } from "../extension/lib/snapshot.js";
import { encodeNative, onJsonLines, onNative } from "../host/framing.mjs";

const node = (nodeId, role, name, childIds = [], extra = {}) => ({
  nodeId, role: { value: role }, name: { value: name }, childIds, ...extra,
});

test("snapshot: ids, sem texto repetido e sem valor digitado", () => {
  const nodes = [
    node("1", "RootWebArea", "Loja", ["2", "4"]),
    node("2", "button", "Comprar", ["3"], { parentId: "1", backendDOMNodeId: 42 }),
    node("3", "StaticText", "Comprar", [], { parentId: "2" }),
    node("4", "textbox", "E-mail", ["5"], { parentId: "1", backendDOMNodeId: 43, value: { value: "ana@example.com" } }),
    node("5", "StaticText", "ana@example.com", [], { parentId: "4" }),
  ];
  assert.equal(summarizeAxTree(nodes), '[42] button "Comprar"\n[43] textbox "E-mail"\n');
});

test("snapshot: corte é avisado", () => {
  const nodes = [node("1", "RootWebArea", "", ["2", "3"]), node("2", "StaticText", "a".repeat(50), [], { parentId: "1" }), node("3", "StaticText", "b".repeat(50), [], { parentId: "1" })];
  assert.match(summarizeAxTree(nodes, { maxChars: 60 }), /CORTADO: 1 de 2/);
});

test("ponta a ponta: MCP -> socket -> host -> extensão falsa", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "acb-"));
  const env = { ...process.env, AC_BRIDGE_DIR: dir };
  const run = (file) => spawn(process.execPath, [new URL(`../host/${file}`, import.meta.url).pathname], { env });
  const mcp = run("mcp-server.mjs");
  t.after(() => mcp.kill());
  const waiting = new Map();
  onJsonLines(mcp.stdout, (m) => waiting.get(m.id)?.(m));
  let seq = 0;
  const rpc = (method, params) =>
    new Promise((resolve) => {
      waiting.set(++seq, resolve);
      mcp.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: seq, method, params }) + "\n");
    });

  const closed = await rpc("tools/call", { name: "page_snapshot" });
  assert.equal(closed.result.isError, true);

  const host = run("native-host.mjs");
  t.after(() => host.kill());
  let hostErr = "";
  host.stderr.on("data", (d) => (hostErr += d));
  onNative(host.stdout, ({ type, id, command }) => {
    if (type !== "ready") host.stdin.write(encodeNative({ id, result: `ok:${command}` }));
  });
  for (let i = 0; i < 100 && !fs.existsSync(path.join(dir, "bridge.sock")); i++) await new Promise((r) => setTimeout(r, 50));
  assert.ok(fs.existsSync(path.join(dir, "bridge.sock")), `socket não subiu: ${hostErr}`);

  assert.deepEqual((await rpc("tools/list")).result.tools.map((x) => x.name), ["page_snapshot", "extract_design"]);
  const reply = await rpc("tools/call", { name: "extract_design" });
  assert.match(reply.result.content[0].text, /não confiável[\s\S]*ok:extract_design$/);
  assert.equal((await rpc("tools/call", { name: "Runtime.evaluate" })).error.code, -32602);
});
