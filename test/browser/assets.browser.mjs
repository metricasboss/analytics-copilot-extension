// Coletores e jornada num Chrome de verdade. Só páginas locais com dados falsos.
import http from "node:http";
import { browserTest } from "./harness.mjs";
import { collectBrand, resolveBrand } from "../../extension/lib/brand.js";
import { captureAssets } from "../../extension/lib/assets.js";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWMjWwAAAABJRU5ErkJggg==", "base64");

browserTest("imagens da marca: lê do que o Chrome já carregou", 6, async ({ cdp, ev, wait, check }) => {
  let hits = 0;
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40" viewBox="0 0 120 40"><path d="M0 0h120v40z" fill="#f37341"/></svg>';
  const pages = {
    "/": `<!doctype html><meta charset="utf-8"><link rel="icon" href="/favicon.png?v=9"><header>
      <a href="/"><img class="logo" src="/logo.png?v=123" alt="Loja" width="120" height="40"></a>
      <a href="/promo"><img src="/banner.png" class="logo-promo" width="100" height="40"></a>
      <a href="/"><svg class="logo-svg" width="100" height="30" viewBox="0 0 100 30"><path d="M0 0h100v30z" fill="#112233"/></svg></a></header>`,
  };
  const server = http.createServer((q, s) => {
    const path = q.url.split("?")[0];
    if (path.endsWith(".png")) { hits++; s.writeHead(200, { "content-type": "image/png", "cache-control": "no-store" }); return s.end(PNG); }
    s.writeHead(pages[path] ? 200 : 404, { "content-type": "text/html; charset=utf-8" }); s.end(pages[path] ?? "");
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  await cdp("Page.enable");
  await cdp("Page.navigate", { url: base + "/" }); await wait(1500);
  const before = hits;
  const raw = await ev(`(${collectBrand})()`);
  const brand = resolveBrand(raw);
  const { assets, notes } = await captureAssets({ logos: brand.logos, icons: [] }, cdp);
  check("nenhuma requisição nova ao servidor para ler as imagens", hits === before);
  const png = assets.find((a) => a.ref === `${base}/logo.png`);
  check("o logo em imagem vem com a chave sem query e os mesmos bytes", Boolean(png) && png.mime === "image/png" && Buffer.from(png.data, "base64").equals(PNG));
  const inline = assets.find((a) => a.mime === "image/svg+xml");
  check("o SVG desenhado na página vem com o código", Boolean(inline) && /<path/.test(Buffer.from(inline.data, "base64").toString()) && /^svg:[0-9a-f]+$/.test(inline.ref));
  const overviewRefs = brand.logos.map((l) => l.url || l.ref);
  check("toda chave de logo do resumo tem imagem", overviewRefs.every((r) => assets.some((a) => a.ref === r.split("?")[0])));
  check("sem nota quando tudo foi lido", notes.length === 0);
  // O que o app vai mostrar é um arquivo solto: precisa abrir como imagem, não só dentro da página.
  const decodes = await ev(`new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img.naturalWidth > 0);
    img.onerror = () => resolve(false);
    img.src = "data:image/svg+xml;base64,${inline.data}";
  })`);
  check("o SVG do logo abre como imagem solta (tem xmlns)", decodes === true);
  server.closeAllConnections(); server.close();
});
