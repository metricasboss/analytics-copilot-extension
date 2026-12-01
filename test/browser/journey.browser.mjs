// Coletores e jornada num Chrome de verdade. Só páginas locais com dados falsos.
import http from "node:http";
import { browserTest } from "./harness.mjs";
import { startRecording, formatJourney, analyzeRecording } from "../../extension/lib/journey.js";

browserTest("jornada: privacidade com valores falsos", 7, async ({ cdp, ev, wait, check, listen }) => {
  let rec = null;
  const enviados = []; // o que sai da página, antes de a extensão filtrar de novo
  listen((method, params) => {
    if (method === "Runtime.bindingCalled") enviados.push(JSON.parse(params.payload));
    rec?.onCdp?.(method, params);
  });
  const FALSOS = ["Zebrafone", "zebrafone", "ZBR-88412xq", "zbr-88412xq", "4999.77", "fulana@exemplo.test", "fulana%40exemplo.test", "11122233344", "01310-930", "01310930", "USR-5521ab", "PED-778812", "778812", "segredo", "Rua Falsa"];
  const item = `{item_id:"ZBR-88412xq",item_name:"Zebrafone Azul",price:4999.77}`;
  const pages = {
    // já existe no dataLayer ANTES de clicar em Gravar
    "/inicio": `<script>window.dataLayer=[{event:"evento_antes_de_gravar"}]</script>`,
    "/natal": `<script>window.dataLayer=window.dataLayer||[];
      // push trocado por um que NÃO chama o anterior, depois da nossa instalação
      function troca(){dataLayer.push=(...a)=>Array.prototype.push.apply(dataLayer,a)}</script>
      <button id=b>x</button><script>b.onclick=()=>{troca();dataLayer.push({event:"select_item",ecommerce:{items:[${item}]}});history.pushState({},"","/zebrafone-azul-zbr-88412xq/p?cep=01310-930")}</script>`,
    "/checkout/": `<script>window.dataLayer=window.dataLayer||[];
      dataLayer.push({event:"begin_checkout",email:"fulana@exemplo.test",cpf:"11122233344",userId:"USR-5521ab","Zebrafone Azul":1,"ZBR-88412xq":2,"01310930":"Rua Falsa",ecommerce:{currency:"BRL",value:4999.77,transaction_id:"PED-778812",items:[{item_id:"x","Zebrafone Azul":1}]}});
      dataLayer.push({event:"comprou_Zebrafone Azul"});dataLayer.push({event:"ver_zbr-88412xq"});
      fetch("/g/collect?v=2&tid=G-TESTE123&en=begin_checkout&ep.transaction_id=PED-778812&ep.Zebrafone%20Azul=segredo&uid=USR-5521ab",{method:"POST"});
      setTimeout(()=>{location.hash="#/payment"},500);setTimeout(()=>{location.hash="#/orderPlaced/PED-778812/fulana@exemplo.test"},1000)</script>`,
  };
  const server = http.createServer((q, s) => { const path = q.url.split("?")[0]; if (path === "/g/collect") { s.writeHead(204); return s.end(); } const html = pages[path] ?? (path.startsWith("/pedido/") || path.endsWith("/p") ? "<p>x</p>" : null); s.writeHead(html ? 200 : 404, { "content-type": "text/html; charset=utf-8" }); s.end(html ?? ""); });
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  await cdp("Page.navigate", { url: base + "/inicio" }); await wait(800);
  rec = await startRecording(cdp, base + "/inicio", (r) => (rec = r)); await wait(800);
  check("o que já estava no dataLayer ao gravar é registrado", rec.events.some(e => e.name === "evento_antes_de_gravar"));
  await cdp("Page.navigate", { url: base + "/natal" }); await wait(800);
  await cdp("Runtime.evaluate", { expression: "document.getElementById('b').click()" }); await wait(900);
  const sel = rec.events.find(e => e.name === "select_item");
  check("select_item fica na página do clique, mesmo com push trocado e troca imediata", Boolean(sel) && !rec.pages[sel.page].url.endsWith("/p"));
  // a loja falsa troca o push: quem lê é a interceptação da troca de rota
  check(`como foi lido: select_item antes da troca de rota (veio ${sel?.via}) e o evento antigo como já presente`, sel?.via === "route" && rec.events.find(e => e.name === "evento_antes_de_gravar")?.via === "start");
  await cdp("Page.navigate", { url: base + "/checkout/#/cart" }); await wait(2200);
  await cdp("Page.navigate", { url: base + "/pedido/Zebrafone-Azul/fulana%40exemplo.test/zbr-88412xq" }); await wait(800);
  await rec.stop();
  const saida = formatJourney(rec) + JSON.stringify(rec.events) + JSON.stringify(rec.pages);
  const vazou = FALSOS.filter(v => saida.includes(v));
  check(`nenhum valor falso na saída (vazaram: ${vazou.join(", ") || "nenhum"})`, !vazou.length);
  // As duas camadas são conferidas à parte: sem isto, a segunda esconde um
  // defeito na primeira. O endereço fica de fora: sai cru da página, de
  // propósito, para separar páginas na memória.
  const nomes = JSON.stringify(enviados.map(({ name, params, itemFields }) => ({ name, params, itemFields })));
  const naOrigem = FALSOS.filter(v => nomes.includes(v));
  check(`a própria página não envia valor como nome (enviou: ${naOrigem.join(", ") || "nenhum"})`, nomes.includes("begin_checkout") && !naOrigem.length);
  const urls = rec.pages.map(p => p.url.replace(base, ""));
  check("etapas por # do checkout aparecem separadas", urls.includes("/checkout/#/cart") && urls.includes("/checkout/#/payment") && urls.some(u => /#\/orderPlaced/.test(u)));
  check("etapas conhecidas e marca de produto continuam legíveis", urls.some(u => u.endsWith("/p")) && urls.some(u => u.startsWith("/checkout")));
  console.log(urls.join("  ·  "));
  server.closeAllConnections(); server.close();
});

browserTest("jornada de ponta a ponta numa loja falsa", 8, async ({ cdp, ev, wait, check, listen }) => {
  let rec = null;
  listen((method, params) => rec?.onCdp?.(method, params));
  const item = `{item_id:"SKU-SEGREDO",item_name:"Camiseta Segredo",price:79.9}`;
  const pages = {
   // dataLayer criado pelo site, depois do nosso script; GTM de mentira troca o push
   "/produto": `<script>window.dataLayer=window.dataLayer||[];dataLayer.push({ecommerce:null});dataLayer.push({event:"view_item",user_email:"ana@example.com",ecommerce:{currency:"BRL",value:79.9,items:[${item}]}});const p=dataLayer.push.bind(dataLayer);dataLayer.push=(...a)=>p(...a);fetch("/g/collect?v=2&tid=G-TESTE123&en=view_item&cu=BRL&pr1=idSKU-SEGREDO~nmX",{method:"POST"})</script><button id=b>Adicionar</button><script>b.onclick=()=>{dataLayer.push({event:"add_to_cart",ecommerce:{value:79.9,items:[${item}]}});location.href="/carrinho?token=segredo"}</script>`,
   // site que recria o array e usa gtag()
   "/carrinho": `<script>window.dataLayer=[];function gtag(){dataLayer.push(arguments)}gtag("config","G-TESTE123");gtag("event","view_cart",{items:[${item}],value:1,currency:"BRL"});navigator.sendBeacon("/g/collect?v=2&tid=G-TESTE123","en=view_cart&epn.value=1&cu=BRL&pr1=idSKU\\nen=scroll")</script><a id=c href="/checkout/123456789">Fechar pedido</a>`,
   "/checkout/123456789": `<script>window.dataLayer=window.dataLayer||[];setTimeout(()=>{dataLayer.push({event:"begin_checkout",ecommerce:{items:[${item}]}});history.pushState({},"","/checkout/entrega")},400)</script>`,
  };
  const server = http.createServer((q, s) => { const path = q.url.split("?")[0]; if (path === "/g/collect") { s.writeHead(204); return s.end(); } s.writeHead(pages[path] ? 200 : 404, { "content-type": "text/html; charset=utf-8" }); s.end(pages[path] ?? ""); });
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  await cdp("Page.navigate", { url: "about:blank" }); await wait(300);
  rec = await startRecording(cdp, base + "/produto", (r) => (rec = r));
  await cdp("Page.navigate", { url: base + "/produto" }); await wait(1500);
  await cdp("Runtime.evaluate", { expression: "document.getElementById('b').click()" }); await wait(1500);   // evento logo antes de sair da página
  await cdp("Runtime.evaluate", { expression: "document.getElementById('c').click()" }); await wait(1800);
  await rec.stop();
  const text = formatJourney(rec), rows = Object.fromEntries(analyzeRecording(rec).rows.map(r => [r.name, r]));
  check("view_item visto no dataLayer e no GA4, uma vez cada", rows.view_item.layer === 1 && rows.view_item.ga4 === 1);
  check("add_to_cart empurrado logo antes de navegar não se perde", rows.add_to_cart.layer === 1);
  check("array recriado + gtag(): view_cart nos dois", rows.view_cart.layer === 1 && rows.view_cart.ga4 === 1);
  check("begin_checkout tardio e SPA", rows.begin_checkout.layer === 1 && rec.pages.at(-1).url.endsWith("/checkout/entrega"));
  check("add_to_cart sem currency é apontado", rows.add_to_cart.notes.join().includes("currency"));
  check("nenhum valor, e-mail, SKU, nome, token ou número de pedido", !/SEGREDO|Segredo|segredo|ana@|79\.9|123456789/.test(text + JSON.stringify(rec.events) + JSON.stringify(rec.pages)));
  const antes = rec.events.length;
  await cdp("Page.navigate", { url: base + "/produto" }); await wait(1000);
  check("depois de terminar, nada é registrado", rec.events.length === antes);
  check("push normal é informado como lido no push", rec.events.some(e => e.name === "view_item" && e.source === "dataLayer" && (e.via === "push" || e.via === "start" || e.via === "poll")) && rec.events.some(e => e.name === "add_to_cart" && e.via === "push"));
  server.closeAllConnections(); server.close();
});
