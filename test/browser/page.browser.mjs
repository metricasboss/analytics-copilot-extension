// Coletores e jornada num Chrome de verdade. Só páginas locais com dados falsos.
import http from "node:http";
import { browserTest } from "./harness.mjs";
import { collectComponents, formatComponents } from "../../extension/lib/components.js";
import { collectImages, formatImages } from "../../extension/lib/images.js";
import { collectBrand, formatBrand, resolveBrand } from "../../extension/lib/brand.js";
import { collectMenus, formatMenus } from "../../extension/lib/menus.js";
import { collectCopy, formatCopy } from "../../extension/lib/copy.js";
import { summarizeAxTree } from "../../extension/lib/snapshot.js";
import { readHeadingText } from "../../extension/lib/headings.js";
import { collectStack, formatStack, globalNames, resolveStack } from "../../extension/lib/stack.js";

browserTest("componentes e imagens", 4, async ({ cdp, ev, wait, check }) => {
  const card = (i) => `<article class="produto-card flex p-4" style="width:200px;border:1px solid #ddd;border-radius:8px;padding:12px"><img src="https://exemplo.invalid/_next/image?url=%2Ffotos%2F${i}.jpg%3Ftoken%3Dsegredo&w=640" width="180" height="120" alt="Produto ${i}"><h3>Produto ${i}</h3><p>R$ ${i}9,90</p><button>Comprar</button></article>`;
  const html = `<!doctype html><body><header><a href="/"><b>Loja</b></a></header><main><div style="display:flex">${[1,2,3,4].map(card).join("")}</div>
  <form data-testid="newsletter" style="padding:10px"><input type="email"><button>Assinar</button></form><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="1" height="1"></main><footer>fim</footer>`;
  const url = "data:text/html;charset=utf-8," + encodeURIComponent(html);
  await cdp("Page.navigate", { url }); await wait(1500);
  const c = await ev(`(${collectComponents})()`), i = await ev(`(${collectImages})()`);
  const cards = c.find(x => x.kind === "repetido");
  check("4 cards de produto viram um componente com preço", cards?.count === 4 && cards.name === "Card com preço");
  check("seletor ignora classe utilitária e conta ocorrências", cards?.selector?.css === "article.produto-card" && cards.selector.matches === 4);
  const form = c.find(x => x.name === "Formulário");
  check("formulário com data-testid e 1 campo", form?.selector?.css === '[data-testid="newsletter"]' && form.fields === 1);
  check("imagem do otimizador sem token", i.list.length === 4 ? i.list.every(x => /\/fotos\/\d\.jpg$/.test(x.url)) : false);
});

browserTest("menus, CTAs e copy", 6, async ({ cdp, ev, wait, check }) => {
  const html = `<!doctype html><meta charset="utf-8"><header><a href="#">Olá, Maria</a><nav><ul>
  <li><a href="https://a.com/fem">Feminino</a><div style="display:none"><ul><li><a href="https://a.com/fem/vestidos">Vestidos</a></li><li><a href="https://a.com/fem/calcas?utm=1">Calças</a><ul><li><a href="https://a.com/fem/calcas/jeans">Jeans</a></li></ul></li></ul></div></li>
  <li><button aria-controls="p">Masculino</button></li><li><a href="https://a.com/sale">Sale</a></li></ul></nav><div id="p" hidden><ul><li><a href="https://a.com/masc/camisas">Camisas</a></li></ul></div></header>
  <footer><div><h3>Ajuda</h3><ul><li><a href="https://a.com/trocas">Trocas</a></li><li><a href="https://a.com/entrega">Entrega</a></li></ul></div></footer>`;
  await cdp("Page.navigate", { url: "data:text/html;charset=utf-8," + encodeURIComponent(html) }); await wait(1200);
  const out = formatMenus(await ev(`(${collectMenus})()`));
  check("3 níveis, inclusive escondidos", /- Feminino[^\n]*\n  - Vestidos[^\n]*\n  - Calças[^\n]*\n    - Jeans/.test(out));
  check("painel ligado por aria-controls vira submenu", /- Masculino\n  - Camisas/.test(out));
  check("título de coluna do rodapé é o pai", /- Ajuda\n  - Trocas/.test(out));
  check("sem saudação com nome e sem query", !out.includes("Maria") && !out.includes("utm"));
  const lp = `<!doctype html><meta charset="utf-8"><title>Cafeteira</title><body><h1>Café em 1 minuto</h1><p>Frete grátis em todo o Brasil. Fale com ana@example.com ou (11) 99999-0000.</p>
  <button style="background:#c2410c;color:#fff;padding:12px 24px">Comprar agora</button><a href="/detalhes?x=1">Saiba mais</a><a href="/q">Quem somos</a><div style="display:none"><button style="background:#c2410c;padding:12px 24px">Comprar oculto</button></div>`;
  await cdp("Page.navigate", { url: "data:text/html;charset=utf-8," + encodeURIComponent(lp) }); await wait(1200);
  const c = formatCopy(await ev(`(${collectCopy})()`));
  check("CTA principal e de texto; link comum e oculto fora", /"Comprar agora" \(principal; 1ª dobra/.test(c) && /"Saiba mais" \(texto/.test(c) && !c.includes('"Quem somos"') && !c.includes("oculto"));
  check("argumento de frete e contato mascarado", /Frete:/.test(c) && !c.includes("example.com") && !c.includes("99999") && c.includes("[e-mail]"));
});

browserTest("preços, tamanho de imagem, seletor e stack", 4, async ({ cdp, ev, wait, check }) => {
  const snapshot = async (url) => { const { nodes } = await cdp("Accessibility.getFullAXTree"); return summarizeAxTree(nodes, { pageUrl: url, headingText: await readHeadingText(nodes, cdp) }); };

  // página local com srcset, card de nome longo, classes com hash e sinais de VTEX
  const svg = (w, h) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"></svg>`;
  const card = (i) => `<article class="styles_card__lseNO is-in vitrine" style="width:220px;height:200px"><a href="/p${i}"><img src="/f-640.svg" srcset="/f-640.svg 640w" sizes="200px" width="200" height="100" alt=""><h3>${"Camiseta básica de algodão ".repeat(7)}</h3><p>R$ ${i}9,99</p></a></article>`;
  const page = `<!doctype html><meta charset="utf-8"><body><script>window.vtex={};window.google_tag_manager={"GTM-TESTE12":{}};document.cookie="_fbp=segredo"</script><div style="display:flex">${[1,2,3,4].map(card).join("")}</div>`;
  const server = http.createServer((q, s) => { if (q.url.startsWith("/f-")) { s.writeHead(200, { "content-type": "image/svg+xml" }); s.end(svg(640, 320)); } else { s.writeHead(200, { "content-type": "text/html" }); s.end(page); } });
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  const local = `http://127.0.0.1:${server.address().port}/`; await cdp("Page.navigate", { url: local }); await wait(1500);
  const s = await snapshot(local);
  check("snapshot real: os 4 preços aparecem", [1,2,3,4].every(i => s.includes(`${i}9,99`)));
  const img = (await ev(`(${collectImages})()`)).list[0];
  check(`srcset: tamanho da variante carregada é 640 (veio ${img.natural})`, img.natural?.[0] === 640);
  const comps = await ev(`(${collectComponents})()`), rep = comps.find(c => c.kind === "repetido");
  check(`seletor sem hash e sem classe de estado (veio ${rep?.selector?.css})`, rep?.selector?.css === "article.vitrine");
  const stack = formatStack(resolveStack(await ev(`(${collectStack})(${JSON.stringify(globalNames())})`)));
  check("stack: VTEX, GTM com ID e pixel; sem valor de cookie", /VTEX/.test(stack) && /GTM-TESTE12/.test(stack) && /Meta Pixel: confiança baixa/.test(stack) && !stack.includes("segredo"));
  server.close();
});
