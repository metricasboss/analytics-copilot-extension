import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { linkTarget, summarizeAxTree } from "../extension/lib/snapshot.js";
import { mergeColors, selectVariables } from "../extension/lib/design.js";
import { formatBrand, resolveBrand } from "../extension/lib/brand.js";
import { formatImages, isOversized } from "../extension/lib/images.js";
import { describeSelector } from "../extension/lib/components.js";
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

test("snapshot: nível do título e destino do link sem query", () => {
  const prop = (name, value) => ({ name, value: { value } });
  const nodes = [
    node("1", "RootWebArea", "", ["2", "3"]),
    node("2", "heading", "Planos", [], { parentId: "1", properties: [prop("level", 3)] }),
    node("3", "link", "Assinar", [], { parentId: "1", backendDOMNodeId: 7, properties: [prop("url", "https://loja.com/assinar?token=abc#x")] }),
  ];
  assert.equal(summarizeAxTree(nodes, { pageUrl: "https://loja.com/" }), '### Planos\n[7] link "Assinar" -> /assinar#x\n');
});

test("links: nada de e-mail, telefone ou código", () => {
  assert.equal(linkTarget("mailto:ana@example.com", "https://a.com/"), "mailto:");
  assert.equal(linkTarget("tel:+5511999990000", "https://a.com/"), "tel:");
  assert.equal(linkTarget("https://wa.me/5511999990000", "https://a.com/"), "https://wa.me");
  assert.equal(linkTarget("javascript:alert(1)", "https://a.com/"), "");
  assert.equal(linkTarget("https://user:senha@b.com/x?q=1", "https://a.com/"), "https://b.com/x");
});

test("links: mantém âncora simples, descarta fragmento com cara de token", () => {
  assert.equal(linkTarget("https://a.com/#solucoes", "https://a.com/"), "#solucoes");
  assert.equal(linkTarget("/precos#planos", "https://a.com/"), "/precos#planos");
  assert.equal(linkTarget("/x#access_token=abc123", "https://a.com/"), "/x");
  assert.equal(linkTarget("/x#eyJhbGciOiJIUzI1NiJ9eyJzdWIiOiIxMjM0NTYifQ", "https://a.com/"), "/x");
});

test("variáveis: apelidos numa linha; raio, fonte e hover não somem", () => {
  const color = (name, value) => ({ name, value, color: true, used: true });
  const many = Array.from({ length: 80 }, (_, i) => color(`--c${i}`, `#0000${String(i).padStart(2, "0")}`));
  const lines = selectVariables([...many, color("--a", "#F37341"), color("--b", "#F37341"), color("--primary-hover", "#E0602F"),
    { name: "--radius", value: "8px" }, { name: "--font-sans", value: "Inter" }]);
  assert.deepEqual(lines.filter((l) => l.kind === "color").length, 30);
  assert.deepEqual(lines.filter((l) => l.kind !== "color").map((l) => l.names[0]), ["--primary-hover", "--radius", "--font-sans"]);
  assert.equal(selectVariables([color("--a", "#F37341"), color("--b", "#F37341")])[0].names.length, 2);
});

test("cores declaradas como variáveis diferentes não se juntam", () => {
  const tokens = new Set(["#F47340", "#F37341"]);
  assert.equal(mergeColors([["#F47340", 58], ["#F37341", 8]], tokens).length, 2);
  assert.deepEqual(mergeColors([["#F27341", 9], ["#F37341", 2]], tokens), [["#F37341", 11]]);
});

test("título: usa o texto do DOM só quando difere em espaços", () => {
  const nodes = [node("1", "RootWebArea", "", ["2"]), node("2", "heading", "Dados àsdecisões", [], { parentId: "1", backendDOMNodeId: 9 })];
  assert.equal(summarizeAxTree(nodes, { headingText: new Map([[9, "Dados às\ndecisões"]]) }), "# Dados às decisões\n");
  assert.equal(summarizeAxTree(nodes, { headingText: new Map([[9, "outro texto"]]) }), "# Dados àsdecisões\n");
});

const signals = (over = {}) => ({
  host: "lojaaurora.com.br", declaredLogo: "", logos: [], icons: [], declared: [], themeColor: null, logoColors: [], buttonColors: [], roles: {},
  names: { jsonld: "", siteName: "", appName: "", logoLabel: "", title: "" }, ...over,
});

test("marca: sinais que concordam dão confiança alta", () => {
  const brand = resolveBrand(signals({
    names: { jsonld: "", siteName: "Loja Aurora", appName: "", logoLabel: "Loja Aurora — início", title: "Ofertas | Loja Aurora" },
    declared: [{ name: "--primary", color: "#F37341" }], buttonColors: [["#FFFFFF", 30], ["#F37341", 7]],
  }));
  assert.equal(brand.name.value, "Loja Aurora");
  assert.equal(brand.name.confidence, "alta");
  assert.deepEqual([brand.colors[0].color, brand.colors[0].confidence, brand.colors.length], ["#F37341", "alta", 1]);
});

test("marca monocromática: preto declarado e no logo é encontrado; botão neutro sozinho não", () => {
  const mono = resolveBrand(signals({ declared: [{ name: "--primary", color: "#0A0A0A" }], logoColors: [["#0A0A0A", 9]] }));
  assert.deepEqual([mono.colors[0].color, mono.colors[0].neutral, mono.colors[0].confidence], ["#0A0A0A", true, "alta"]);
  assert.equal(resolveBrand(signals({ buttonColors: [["#000000", 20]] })).colors.length, 0);
});

test("marca sem sinais: usa o domínio e não inventa cor nem logo", () => {
  const text = formatBrand(resolveBrand(signals()));
  assert.match(text, /Nome: lojaaurora\.com\.br \(confiança baixa: domínio\)/);
  assert.match(text, /Cor principal: não identificada[\s\S]*Logo: não identificado/);
});

test("imagens: pesada é marcada e o corte é informado", () => {
  const image = (n, over = {}) => ({ url: `https://a.com/${n}.png`, source: "img", count: 1, width: 100, height: 100, natural: [100, 100], alt: null, lazy: false, firstFold: false, inLink: false, ...over });
  assert.equal(isOversized(image(1, { natural: [1200, 1200] }), 2), true);
  assert.equal(isOversized(image(1, { natural: [400, 400] }), 2), false);
  assert.equal(isOversized({ ...image(1, { natural: [1200, 1200] }), url: "https://a.com/logo.svg" }, 2), false);
  const text = formatImages({ total: 3, list: [image(1), image(2), image(3)], skipped: { inline: 1, pixels: 2 }, density: 1 }, 2);
  assert.match(text, /\(2 de 3\)[\s\S]*Sem atributo alt: 3[\s\S]*2 pixels de rastreio/);
  assert.ok(!text.includes("3.png"));
});

test("seletor que erra a contagem é marcado como impreciso", () => {
  const selector = { css: "button.x", basis: "classe", matches: 23 };
  assert.match(describeSelector({ selector, count: 2 }), /impreciso.*pega 23, mais que as 2/);
  assert.match(describeSelector({ selector: { ...selector, matches: 1 }, count: 5 }), /pega só 1 de 5/);
  assert.match(describeSelector({ selector: { ...selector, matches: 2 }, count: 2 }), /Seletor sugerido/);
});

test("cores quase iguais são somadas; transparências diferentes não", () => {
  assert.deepEqual(mergeColors([["#F47340", 58], ["#F37341", 8], ["#F37341 50%", 2], ["#000000", 1]]), [
    ["#F47340", 66], ["#F37341 50%", 2], ["#000000", 1],
  ]);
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
  assert.match(closed.result.content[0].text, /Ponte fechada.*ENOENT/);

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
