// Gravação da jornada: passos, dataLayer e envios ao GA4. Funções puras e um
// gravador que recebe os eventos do CDP. A extensão só observa.
import { observeDataLayer } from "./journey-page.js";

export const BINDING = "__acJourneySend";
const MAX_ENTRIES = 800;

// Eventos de e-commerce do GA4, na ordem da jornada. "required" conforme a
// documentação consultada em 2026-12-01 (parte lida por resumo: a confirmar).
export const EXPECTED = [
  ["view_promotion", ["items"], true], ["select_promotion", [], true], ["view_item_list", ["items"]],
  ["select_item", ["items"]], ["view_item", ["items"]], ["add_to_wishlist", ["items"], true],
  ["add_to_cart", ["items"]], ["view_cart", ["items", "value"]], ["remove_from_cart", ["items", "value"], true],
  ["begin_checkout", ["items"]], ["add_shipping_info", ["items"]], ["add_payment_info", ["items"]],
  ["purchase", ["transaction_id", "items"]], ["refund", ["transaction_id"], true],
];

// Endereço: não dá para adivinhar se um trecho é seguro (slug leva nome de
// produto e SKU; caminho leva pedido ou e-mail). Só passam nomes de etapa
// conhecidos; o resto vira [página].
const STEPS = new Set(("carrinho cart checkout sacola bag minicart identificacao identification login cadastro register " +
  "email profile entrega shipping delivery frete endereco address pagamento payment revisao review " +
  "orderplaced order-placed confirmacao confirmation obrigado thank-you thankyou success sucesso " +
  "pedido order compra finalizar busca search wishlist favoritos account conta p").split(" "));

const maskSegments = (parts) => parts.map((part) => (part === "" || STEPS.has(part.toLowerCase()) ? part : "[página]")).join("/");

function parts(value) {
  try {
    const u = new URL(value);
    return /^https?:$/.test(u.protocol) ? u : null;
  } catch {
    return null;
  }
}

export function safeUrl(value) {
  const u = parts(value);
  if (!u) return "";
  // Checkouts em SPA trocam de etapa só pelo # (ex.: #/payment).
  const route = u.hash.match(/^#!?\/([^?]*)/);
  const hash = route ? `#/${maskSegments(route[1].split("/"))}` : "";
  return u.origin + maskSegments(u.pathname.split("/")) + hash;
}

// Identidade da página, só em memória, para não juntar duas páginas diferentes
// que ficam iguais depois de mascaradas. Nunca vai para o relatório.
const pageKey = (value) => {
  const u = parts(value);
  return u ? u.origin + u.pathname + (u.hash.startsWith("#/") || u.hash.startsWith("#!/") ? u.hash.split("?")[0] : "") : "";
};

// Nome de evento ou campo: sem espaço e sem sequência de 4+ dígitos, que é a
// cara de valor usado como nome (produto, SKU, CEP, pedido).
const safeName = (v) =>
  typeof v === "string" && /^[A-Za-z0-9_.\-:]{1,50}$/.test(v) && !/\d{4,}/.test(v) && !/[A-Za-z]{2,}-\d{2,}/.test(v)
    ? v : "[nome omitido]";

// Uma chamada /g/collect leva um evento na URL ou vários, um por linha no corpo.
export function parseGa4Hit(url, body = "") {
  let u;
  try { u = new URL(url); } catch { return []; }
  if (!/\/g\/collect$/.test(u.pathname)) return [];
  const tid = u.searchParams.get("tid") ?? "";
  if (!/^G-[A-Z0-9]{4,14}$/.test(tid)) return [];
  const lines = body ? body.split(/\r?\n/).filter(Boolean) : [""];
  return lines.flatMap((line) => {
    const all = new URLSearchParams(u.search);
    for (const [k, v] of new URLSearchParams(line)) all.set(k, v);
    const name = all.get("en");
    if (!name) return [];
    const params = {};
    const itemFields = new Set();
    let items = 0;
    for (const [key, value] of all) {
      const custom = key.match(/^epn?\.(.+)$/);
      if (custom) params[safeName(custom[1])] = key.startsWith("epn.") ? "number" : "string";
      if (/^pr\d+$/.test(key)) {
        items++;
        // Formato do item: "idSKU~nmNome~pr9.9". Só os prefixos conhecidos.
        for (const piece of value.split("~")) {
          if (piece.startsWith("id")) itemFields.add("item_id");
          if (piece.startsWith("nm")) itemFields.add("item_name");
        }
      }
    }
    const currency = all.get("cu") ?? "";
    if (currency) params.currency = "string";
    if (items) params.items = "array";
    return [{
      name: safeName(name), source: "ga4", tid, params, items: items || null, itemFields: [...itemFields],
      currency: /^[A-Z]{3}$/.test(currency) ? currency : "",
    }];
  });
}

const VIA_NAMES = { push: 1, poll: 1, route: 1, pagehide: 1, start: 1 };

// O que chega da página também é dado não confiável: revalida tudo.
export function parsePageMessage(payload) {
  let data;
  try { data = JSON.parse(String(payload).slice(0, 20000)); } catch { return null; }
  if (!data || typeof data !== "object") return null;
  if (data.clear) return { clear: true };
  if (!["dataLayer", "gtag"].includes(data.source)) return null;
  const types = ["string", "number", "boolean", "object", "array", "null", "undefined", "function"];
  return {
    name: safeName(data.name),
    source: data.source,
    params: Object.fromEntries(Object.entries(data.params ?? {}).slice(0, 80)
      .map(([k, v]) => [safeName(k), types.includes(v) ? v : "?"])),
    items: Number.isInteger(data.items) ? data.items : null,
    itemFields: (Array.isArray(data.itemFields) ? data.itemFields : []).slice(0, 30).map(safeName),
    currency: /^[A-Z]{3}$/.test(data.currency) ? data.currency : "",
    via: Object.hasOwn(VIA_NAMES, data.via) ? data.via : "",
    url: safeUrl(data.url),
    key: pageKey(data.url),
    rawUrl: String(data.url ?? ""),
  };
}

export function createRecording(now = Date.now) {
  const rec = { startedAt: now(), stoppedAt: null, pages: [], events: [], clears: 0, dropped: 0 };
  const keys = []; // identidades cruas, fora do objeto serializável
  rec.addPage = (url, key = pageKey(url)) => {
    const clean = safeUrl(url);
    if (!clean) return -1;
    if (keys.at(-1) !== key) {
      keys.push(key);
      rec.pages.push({ url: clean, at: now() });
    }
    return rec.pages.length - 1;
  };
  rec.add = (input) => {
    if (!input) return;
    const { key, rawUrl, ...event } = input;
    if (event.clear) { rec.clears++; return; }
    if (rec.events.length >= MAX_ENTRIES) { rec.dropped++; return; }
    // O evento fica na página em que foi lido, mesmo que a mensagem chegue
    // depois da troca; só cria página se ela ainda não foi vista.
    let page = key ? keys.lastIndexOf(key) : -1;
    if (page < 0 && key && rawUrl) page = rec.addPage(rawUrl, key);
    rec.events.push({ ...event, at: now(), page: page >= 0 ? page : Math.max(0, rec.pages.length - 1) });
  };
  return rec;
}

const missing = (event, required) => {
  const out = required.filter((p) => !(p in event.params));
  if ("value" in event.params && !("currency" in event.params)) out.push("currency");
  if (event.items && !event.itemFields.some((f) => f === "item_id" || f === "item_name")) out.push("item_id ou item_name");
  return out;
};

export function analyzeRecording(rec) {
  const rows = EXPECTED.map(([name, required, optional]) => {
    const all = rec.events.filter((e) => e.name === name);
    const layer = all.filter((e) => e.source !== "ga4");
    const ga4 = all.filter((e) => e.source === "ga4");
    const notes = [];
    for (const [label, list] of [["dataLayer", layer], ["GA4", ga4]]) {
      const gaps = [...new Set(list.flatMap((e) => missing(e, required)))];
      if (gaps.length) notes.push(`no ${label} falta: ${gaps.join(", ")}`);
      const perPage = new Map();
      for (const e of list) {
        const key = `${e.page}|${e.tid ?? ""}`;
        perPage.set(key, (perPage.get(key) ?? 0) + 1);
      }
      const most = Math.max(0, ...perPage.values());
      if (most > 1) notes.push(`${most}× na mesma página no ${label}: confira se é duplicação`);
    }
    const tids = [...new Set(ga4.map((e) => e.tid))];
    if (tids.length > 1) notes.push(`vai para ${tids.length} IDs: ${tids.join(", ")}`);
    const status = layer.length && ga4.length ? "visto nos dois"
      : layer.length ? "no dataLayer; envio ao GA4 não visto"
      : ga4.length ? "enviado ao GA4; não visto no dataLayer"
      : "não visto";
    return { name, optional: Boolean(optional), layer: layer.length, ga4: ga4.length, status, notes };
  });
  const known = new Set(EXPECTED.map(([name]) => name));
  const others = new Map();
  for (const e of rec.events) {
    if (known.has(e.name)) continue;
    const o = others.get(e.name) ?? { layer: 0, ga4: 0 };
    o[e.source === "ga4" ? "ga4" : "layer"]++;
    others.set(e.name, o);
  }
  return { rows, others: [...others] };
}

const VIA = { push: "no push", poll: "na leitura periódica", route: "antes da troca de rota", pagehide: "na saída da página", start: "já estava ao gravar" };
const ECOMMERCE = new Set(EXPECTED.map(([name]) => name));

const eventLine = (e) => {
  const fields = Object.keys(e.params).slice(0, 8).join(", ");
  const items = e.items === null ? "" : `; ${e.items} item(ns)${e.itemFields.length ? `: ${e.itemFields.slice(0, 6).join(", ")}` : ""}`;
  return `${e.source === "ga4" ? `GA4 ${e.tid}` : e.source}: ${e.name}${fields ? ` (${fields}${items})` : ""}${e.currency ? ` ${e.currency}` : ""}`;
};

// Linhas de uma página: repetições em sequência se juntam; se passar do limite,
// os eventos de e-commerce ficam e o resto sai, com a conta do que saiu.
function pageLines(events, openedAt, max) {
  const groups = [];
  for (const e of events) {
    const text = eventLine(e);
    const last = groups.at(-1);
    if (last?.text === text) last.count++;
    else groups.push({ text, count: 1, first: e, important: ECOMMERCE.has(e.name) });
  }
  let keep = groups;
  if (groups.length > max) {
    const chosen = new Set([...groups.filter((g) => g.important), ...groups.filter((g) => !g.important)].slice(0, max));
    keep = groups.filter((g) => chosen.has(g));
  }
  const lines = keep.map((g) => {
    // Como e quando foi lido: só nos de e-commerce, para investigar a página certa.
    const how = g.important && g.first.source !== "ga4" && VIA[g.first.via]
      ? ` [${VIA[g.first.via]}, +${Math.max(0, g.first.at - openedAt)} ms]` : "";
    return `- ${g.text}${g.count > 1 ? ` ×${g.count}` : ""}${how}`;
  });
  const left = groups.length - keep.length;
  if (left) {
    const important = groups.filter((g) => g.important && !keep.includes(g)).length;
    lines.push(`- ${left} linha(s) omitida(s) nesta página${important ? `, ${important} de e-commerce` : ""}`);
  }
  return lines;
}

export function formatJourney(rec, { lineBudget = 100 } = {}) {
  if (!rec) return "Nenhuma jornada gravada. Compartilhe a aba e clique em \"Gravar jornada\" na extensão.\n";
  const { rows, others } = analyzeRecording(rec);
  const out = [
    `# Jornada ${rec.stoppedAt ? "gravada" : "em gravação"}`,
    `Páginas: ${rec.pages.length}. Eventos observados: ${rec.events.length}${rec.dropped ? ` (+${rec.dropped} descartados no limite)` : ""}. Limpezas de ecommerce: ${rec.clears}.`,
    `Só nomes, campos e tipos; valores não são coletados (exceto a moeda).`,
    ``, `## Linha do tempo`,
  ];
  // O orçamento é dividido entre as páginas: o fim da jornada nunca some.
  const perPage = Math.max(4, Math.floor(lineBudget / Math.max(1, rec.pages.length)));
  out.push(`O tempo entre colchetes é contado a partir da abertura da página. "no push" quer dizer que o endereço é o do instante em que o site enviou o evento.`);
  rec.pages.forEach((page, index) => {
    out.push(`### ${index + 1}. ${page.url}`);
    out.push(...pageLines(rec.events.filter((e) => e.page === index), page.at, perPage));
  });
  out.push(``, `## Plano de mensuração (e-commerce do GA4)`);
  for (const r of rows) {
    out.push(`- ${r.name}${r.optional ? " (se a loja tiver a função)" : ""}: ${r.status}; dataLayer ${r.layer}×, GA4 ${r.ga4}×${r.notes.length ? `. ${r.notes.join(". ")}` : ""}`);
  }
  if (others.length) {
    out.push(``, `## Outros eventos`, ...others.slice(0, 30).map(([name, o]) => `- ${name}: dataLayer ${o.layer}×, GA4 ${o.ga4}×`));
  }
  out.push(``, `"Não visto" não prova que o evento falta: a etapa pode não ter sido percorrida. Envios pelo servidor, por iframes ou service workers não aparecem, o consentimento muda o comportamento, e ver a chamada não prova que o GA4 aceitou o evento.`);
  return out.join("\n") + "\n";
}

// Liga o gravador a uma aba. "send" executa um comando CDP. onCreate entrega o
// gravador ANTES da primeira leitura, para quem repassa os eventos do CDP.
export async function startRecording(send, currentUrl, onCreate = () => {}) {
  const recording = createRecording();
  recording.addPage(currentUrl);
  let identifier;

  recording.onCdp = async (method, params) => {
    if (recording.stoppedAt) return;
    if (method === "Runtime.bindingCalled" && params.name === BINDING) {
      recording.add(parsePageMessage(params.payload));
    } else if (method === "Page.frameNavigated" && !params.frame.parentId) {
      recording.addPage(params.frame.url + (params.frame.urlFragment ?? ""));
    } else if (method === "Page.navigatedWithinDocument") {
      recording.addPage(params.url);
    } else if (method === "Network.requestWillBeSent" && params.request.url.includes("/g/collect")) {
      let body = params.request.postData ?? "";
      if (!body && params.request.hasPostData) {
        body = (await send("Network.getRequestPostData", { requestId: params.requestId }).catch(() => ({}))).postData ?? "";
      }
      for (const hit of parseGa4Hit(params.request.url, body)) recording.add(hit);
    }
  };
  recording.stop = async () => {
    if (recording.stoppedAt) return;
    await send("Runtime.evaluate", { expression: "window.__acJourney?.scan('poll'); window.__acJourney?.stop()" }).catch(() => {});
    recording.stoppedAt = Date.now();
    await send("Page.removeScriptToEvaluateOnNewDocument", { identifier }).catch(() => {});
    await send("Runtime.removeBinding", { name: BINDING }).catch(() => {});
    await send("Network.disable").catch(() => {});
    await send("Page.disable").catch(() => {});
    await send("Runtime.disable").catch(() => {});
  };
  onCreate(recording);

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Network.enable", { maxPostDataSize: 65536 });
  await send("Runtime.addBinding", { name: BINDING });
  const source = `(${observeDataLayer})(${JSON.stringify(BINDING)})`;
  ({ identifier } = await send("Page.addScriptToEvaluateOnNewDocument", { source }));
  await send("Runtime.evaluate", { expression: source });
  return recording;
}
