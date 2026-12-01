import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { compactRuns, linkTarget, summarizeAxTree } from "../extension/lib/snapshot.js";
import { mergeColors, selectVariables } from "../extension/lib/design.js";
import { formatBrand, resolveBrand } from "../extension/lib/brand.js";
import { formatImages, isOversized } from "../extension/lib/images.js";
import { describeSelector } from "../extension/lib/components.js";
import { formatStack, resolveStack } from "../extension/lib/stack.js";
import { formatMenus } from "../extension/lib/menus.js";
import { formatCopy } from "../extension/lib/copy.js";
import { eventIcon, ICON_PATHS } from "../extension/lib/event-icons.js";
import { EXPECTED } from "../extension/lib/journey.js";
import { analyzeRecording, createRecording, formatJourney, parseGa4Hit, parsePageMessage, safeUrl } from "../extension/lib/journey.js";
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

  assert.deepEqual((await rpc("tools/list")).result.tools.map((x) => x.name), ["capture_overview", "capture_journey", "journey_report", "detect_stack", "page_snapshot", "extract_design"]);
  const reply = await rpc("tools/call", { name: "extract_design" });
  assert.match(reply.result.content[0].text, /não confiável[\s\S]*ok:extract_design$/);
  assert.equal((await rpc("tools/call", { name: "Runtime.evaluate" })).error.code, -32602);
});

const card = (price) => {
  const long = "Camiseta masculina básica de algodão ".repeat(6) + price;
  return [
    node("1", "RootWebArea", "", ["2"]),
    node("2", "link", long, ["3", "4"], { parentId: "1", backendDOMNodeId: 5 }),
    node("3", "StaticText", "Camiseta masculina básica de algodão", [], { parentId: "2" }),
    node("4", "StaticText", price, [], { parentId: "2" }),
  ];
};

test("snapshot: preço depois do corte do nome não some", () => {
  assert.match(summarizeAxTree(card("R$ 79,99")), /R\$ 79,99/);
});

test("snapshot: preço que já está no nome mostrado não se repete; preços iguais de dois produtos ficam", () => {
  const nodes = [node("1", "RootWebArea", "", ["2", "3"]),
    node("2", "StaticText", "R$ 59,99", [], { parentId: "1" }), node("3", "StaticText", "R$ 59,99 no Pix hoje", [], { parentId: "1" })];
  assert.equal(summarizeAxTree(nodes).match(/59,99/g).length, 2);
});

test("snapshot: tamanhos viram uma linha com ID e estado", () => {
  const lines = ["PP", "P", "M", "G"].map((s, i) => `  [${i + 1}] button "${s}"${s === "M" ? " (disabled)" : ""}`);
  assert.deepEqual(compactRuns([...lines, '  [9] button "Adicionar à sacola"']),
    ["  button ×4: [1] PP · [2] P · [3] M (disabled) · [4] G", '  [9] button "Adicionar à sacola"']);
  assert.equal(compactRuns(lines.slice(0, 3)).length, 3);
});

test("marca: neutro com um sinal só não vira cor principal; rótulo de link não vira nome", () => {
  const brand = resolveBrand(signals({ logoColors: [["#FFFFFF", 4]], names: { jsonld: "Hering", siteName: "", appName: "", logoLabel: "Voltar para a Homepage", title: "" } }));
  assert.equal(brand.colors.length, 0);
  assert.deepEqual(brand.name.alternatives, []);
});

test("marca: logo visto na página vem antes do declarado", () => {
  const brand = resolveBrand(signals({ declaredLogo: "https://a.com/preto.svg", logos: [{ kind: "imagem", url: "https://a.com/branco.svg", home: true, named: true }] }));
  assert.deepEqual(brand.logos.map((l) => l.url), ["https://a.com/branco.svg", "https://a.com/preto.svg"]);
});

const stackSignals = (over = {}) => ({ url: "https://loja.com/", generator: "", addresses: [], globals: [], cookies: [], ids: [], ...over });

test("stack: sinais de tipos diferentes dão confiança alta; cookie sozinho, baixa", () => {
  const { found } = resolveStack(stackSignals({ globals: ["vtex"], addresses: ["https://loja.vtexassets.com/a.js"], cookies: ["_fbp"] }));
  assert.deepEqual(found.map((f) => [f.name, f.confidence]), [["VTEX", "alta"], ["Meta Pixel", "baixa"]]);
});

test("stack: IDs vão para a ferramenta certa; sem sinal não inventa", () => {
  const text = formatStack(resolveStack(stackSignals({ ids: ["GTM-ABC123", "G-XYZ98765", "AW-123456"] })));
  assert.match(text, /Google Tag Manager \(GTM-ABC123\)/);
  assert.match(text, /Google Analytics 4 \(G-XYZ98765\)/);
  assert.match(text, /Google Ads \(AW-123456\)/);
  assert.match(text, /Nenhuma das conhecidas/);
  assert.ok(!/VTEX|Shopify/.test(text));
});

test("snapshot: título repetido dentro do link sai; o preço fica na linha do link", () => {
  const nodes = [node("1", "RootWebArea", "", ["2"]), node("2", "link", "Pijamas A partir de R$79,99", ["3"], { parentId: "1", backendDOMNodeId: 4 }),
    node("3", "heading", "A partir de R$79,99", [], { parentId: "2" })];
  assert.equal(summarizeAxTree(nodes), '[4] link "Pijamas A partir de R$79,99"\n');
});

test("menus: hierarquia indentada e corte informado", () => {
  const menus = [{ name: "Menu principal", items: [{ label: "Feminino", path: "/feminino", children: [{ label: "Vestidos", path: "/feminino/vestidos", children: [] }] }] }];
  const text = formatMenus({ menus, cut: false });
  assert.match(text, /- Feminino -> \/feminino\n  - Vestidos -> \/feminino\/vestidos/);
  assert.match(formatMenus({ menus, cut: false }, 2), /CORTADO: 1 linhas/);
});

test("copy: ausências são ditas e o total aparece quando há corte", () => {
  const ctas = Array.from({ length: 3 }, (_, i) => ({ text: `Comprar ${i}`, kind: "principal", count: 1, firstFold: false, destination: "", where: "x" }));
  const text = formatCopy({ title: "t", description: "", h1: [], sections: [], sectionsTotal: 0, ctas, ctasTotal: 3, triggers: [] }, { maxCtas: 2 });
  assert.match(text, /2 de 3/);
  assert.match(text, /Meta description: ausente[\s\S]*H1 \(0\): ausente/);
});

test("jornada: URL sem query, sem e-mail nem número de pedido", () => {
  assert.equal(safeUrl("https://l.com/pedido/123456789/ana%40x.com?t=1#a"), "https://l.com/pedido/[página]/[página]");
  assert.equal(safeUrl("https://l.com/tenis-azul-ab12/p?sku=9"), "https://l.com/[página]/p");
  assert.equal(safeUrl("https://l.com/checkout/#/payment"), "https://l.com/checkout/#/payment");
  assert.equal(safeUrl("https://l.com/checkout/#/orderPlaced/v123-01/a@b.com"), "https://l.com/checkout/#/orderPlaced/[página]/[página]");
});

test("jornada: envio em lote ao GA4 vira eventos, sem valores", () => {
  const hits = parseGa4Hit("https://www.google-analytics.com/g/collect?v=2&tid=G-ABC1234&cid=999.888",
    "en=view_item&cu=BRL&epn.value=79.9&pr1=idSKU1~nmCamiseta~pr79.9\nen=add_to_cart&ep.transaction_id=PEDIDO-SECRETO");
  assert.deepEqual(hits.map((h) => h.name), ["view_item", "add_to_cart"]);
  assert.deepEqual([hits[0].items, hits[0].itemFields, hits[0].currency], [1, ["item_id", "item_name"], "BRL"]);
  assert.ok(!JSON.stringify(hits).match(/79\.9|SECRETO|Camiseta|999\.888/));
  assert.deepEqual(parseGa4Hit("https://x.com/outra?tid=G-ABC1234&en=x"), []);
});

test("jornada: mensagem da página é revalidada", () => {
  const event = parsePageMessage(JSON.stringify({ name: "ana@example.com", source: "dataLayer", params: { "12345678901": "string", value: "79,90" }, currency: "dinheiro", url: "javascript:1" }));
  assert.deepEqual([event.name, event.params, event.currency, event.url], ["[nome omitido]", { "[nome omitido]": "string", value: "?" }, "", ""]);
  assert.equal(parsePageMessage("não é json"), null);
});

test("jornada: plano aponta lacuna, falta de parâmetro e repetição; não visto não vira erro", () => {
  const rec = createRecording(() => 1);
  rec.addPage("https://l.com/p");
  const ev = (name, source, params, extra = {}) => ({ name, source, params, items: "items" in params ? 1 : null, itemFields: ["item_id"], currency: "", ...extra });
  rec.add(ev("add_to_cart", "dataLayer", { items: "array", value: "number" }));
  rec.add(ev("add_to_cart", "dataLayer", { items: "array", value: "number" }));
  rec.add(ev("view_item", "dataLayer", { items: "array" }));
  rec.add(ev("view_item", "ga4", { items: "array" }, { tid: "G-ABC1234" }));
  const row = Object.fromEntries(analyzeRecording(rec).rows.map((r) => [r.name, r]));
  assert.equal(row.view_item.status, "visto nos dois");
  assert.equal(row.add_to_cart.status, "no dataLayer; envio ao GA4 não visto");
  assert.match(row.add_to_cart.notes.join(" "), /falta: currency.*2× na mesma página/);
  assert.deepEqual([row.purchase.status, row.purchase.notes], ["não visto", []]);
  assert.match(formatJourney(rec), /não prova que o evento falta/);
  assert.match(formatJourney(null), /Nenhuma jornada/);
});

test("jornada longa: todas as páginas aparecem, repetições se juntam e o checkout não some", () => {
  let clock = 0;
  const rec = createRecording(() => (clock += 10));
  const ev = (name, extra = {}) => ({ name, source: "dataLayer", params: {}, items: null, itemFields: [], currency: "", via: "push", ...extra });
  for (let p = 1; p <= 9; p++) {
    rec.addPage(`https://l.com/x${p}/p`);
    for (let i = 0; i < 40; i++) rec.add(ev(`ruido_${i}`));
    for (let i = 0; i < 18; i++) rec.add(ev("sendFinalBatch"));
  }
  rec.addPage("https://l.com/checkout/#/payment");
  for (let i = 0; i < 30; i++) rec.add(ev(`ruido_${i}`));
  rec.add(ev("add_payment_info"));
  const text = formatJourney(rec);
  assert.equal(text.match(/^### \d+\./gm).length, 10);
  assert.match(text, /\d+ linha\(s\) omitida\(s\) nesta página/);
  assert.match(text.split("### 10.")[1].split("## Plano")[0], /add_payment_info \[no push, \+\d+ ms\]/);
  assert.match(text, /### 1\.[\s\S]*?omitid[\s\S]*?### 2\./);
  assert.ok(text.length < 14000, `relatório grande demais: ${text.length}`);
});

test("jornada: repetição em sequência vira ×N", () => {
  const rec = createRecording(() => 1);
  rec.addPage("https://l.com/");
  for (let i = 0; i < 18; i++) rec.add({ name: "sendFinalBatch", source: "dataLayer", params: {}, items: null, itemFields: [], currency: "" });
  assert.match(formatJourney(rec), /- dataLayer: sendFinalBatch ×18/);
});

test("ícone por evento: todos os do GA4 têm o seu; os da loja caem pelo nome; resto é genérico", () => {
  for (const [name] of EXPECTED) assert.equal(eventIcon(name).from, "ga4", name);
  assert.deepEqual(["varify", "abtest_broker_init", "beonly_view_promotion", "cartLoaded", "javascript_error", "trinioUserData", "xpto"].map((n) => eventIcon(n).icon),
    ["flask", "flask", "megaphone", "cart", "bug", "user", "bolt"]);
  assert.equal(eventIcon("__proto__").icon, "bolt");
  for (const name of [...EXPECTED.map(([n]) => n), "page_view", "xpto"]) assert.ok(ICON_PATHS[eventIcon(name).icon]);
});
