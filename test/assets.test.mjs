import test from "node:test";
import assert from "node:assert/strict";
import { captureAssets, MAX_ASSET_BYTES, MAX_TOTAL_BYTES } from "../extension/lib/assets.js";
import { assetsCapture } from "../extension/lib/capture.js";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWMjWwAAAABJRU5ErkJggg==", "base64");
const url = (name) => `https://cdn.loja.test/${name}`;

// Um Chrome simulado só com o que a captura usa: árvore de recursos e conteúdo.
function fakeChrome(resources, { fail = [] } = {}) {
  return async (method, params) => {
    if (method === "Page.getResourceTree") return { frameTree: { frame: { id: "F1" }, resources } };
    if (method === "Page.getResourceContent") {
      const found = resources.find((r) => r.url === params.url);
      if (!found || fail.includes(params.url)) throw new Error("No resource with given URL found");
      return { content: found.body.toString("base64"), base64Encoded: true };
    }
    throw new Error(`inesperado: ${method}`);
  };
}
const res = (name, body, mimeType = "image/png") => ({ url: url(name), type: "Image", mimeType, body });
const want = (...list) => ({ logos: list.filter((l) => !l.icon), icons: list.filter((l) => l.icon).map((l) => ({ url: l.url })) });

test("assets: lê o que a página já carregou, pela URL exata, e liga pela chave sem query", async () => {
  const withQuery = { url: `${url("logo.png")}?v=123&token=segredo` };
  const cdp = fakeChrome([{ url: withQuery.url, type: "Image", mimeType: "image/png", body: PNG }]);
  const { assets, notes } = await captureAssets({ logos: [withQuery], icons: [] }, cdp);
  assert.deepEqual(assets.map((a) => [a.ref, a.mime]), [[url("logo.png"), "image/png"]]);
  assert.equal(Buffer.from(assets[0].data, "base64").equals(PNG), true);
  assert.deepEqual(notes, []);
});

test("assets: SVG desenhado na página vai pelo código, com a chave calculada na própria página", async () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><path d="M0 0h10v10z"/></svg>';
  const { assets } = await captureAssets({ logos: [{ url: "", ref: "svg:abc123", svg }], icons: [] }, fakeChrome([]));
  assert.equal(assets[0].ref, "svg:abc123");
  assert.equal(assets[0].mime, "image/svg+xml");
  assert.equal(Buffer.from(assets[0].data, "base64").toString(), svg);
});

test("assets: o que não vale entra como nota, sem derrubar o resto", async () => {
  const big = Buffer.alloc(MAX_ASSET_BYTES + 1, 1);
  const cdp = fakeChrome([res("ok.png", PNG), res("grande.png", big), res("script.js", Buffer.from("alert(1)"), "application/javascript"), res("x.png", PNG)], { fail: [url("x.png")] });
  const { assets, notes } = await captureAssets(
    { logos: [{ url: url("ok.png") }, { url: url("grande.png") }, { url: url("script.js") }, { url: url("x.png") }, { url: url("fora.png") }], icons: [] }, cdp);
  assert.deepEqual(assets.map((a) => a.ref), [url("ok.png")]);
  assert.equal(notes.length, 4);
  assert.ok(notes.every((n) => !n.includes("cdn.loja.test")), "nota sem endereço");
});

test("assets: SVG com script ou referência externa é recusado", async () => {
  for (const svg of ['<svg><script>alert(1)</script></svg>', '<svg onload="x()"></svg>', '<svg><image href="https://x.test/a.png"/></svg>', '<svg><foreignObject/></svg>']) {
    const { assets, notes } = await captureAssets({ logos: [{ url: "", ref: "svg:1", svg }], icons: [] }, fakeChrome([]));
    assert.deepEqual(assets, [], svg);
    assert.equal(notes.length, 1);
  }
});

test("assets: respeita o total e repete o mesmo arquivo uma vez só", async () => {
  const half = Buffer.alloc(MAX_ASSET_BYTES - 10, 7);
  const names = Array.from({ length: 10 }, (_, i) => `${i}.png`);
  const cdp = fakeChrome(names.map((n) => res(n, half)));
  const { assets, notes } = await captureAssets({ logos: names.map((n) => ({ url: url(n) })), icons: [] }, cdp);
  assert.ok(assets.reduce((sum, a) => sum + Buffer.from(a.data, "base64").length, 0) <= MAX_TOTAL_BYTES);
  assert.ok(notes.some((n) => /total/.test(n)));
  const same = await captureAssets({ logos: [{ url: url("a.png") }, { url: url("a.png") }], icons: [{ url: url("a.png") }] }, fakeChrome([res("a.png", PNG)]));
  assert.equal(same.assets.length, 1);
});

test("assets: o JSON leva protocolo, origem e só os campos combinados", () => {
  const out = JSON.parse(assetsCapture({ url: "https://loja.test/", assets: [{ ref: "r", mime: "image/png", data: "AA==", extra: "x" }], notes: [] }, 0));
  assert.deepEqual(Object.keys(out).sort(), ["assets", "capturedAt", "kind", "notes", "protocol", "source"]);
  assert.deepEqual(out.assets, [{ ref: "r", mime: "image/png", data: "AA==" }]);
  assert.equal(out.kind, "assets");
  assert.equal(out.source.host, "loja.test");
});
