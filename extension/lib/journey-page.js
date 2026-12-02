// Roda no CONTEXTO DA PÁGINA, antes dos scripts do site e em cada navegação.
// Só observa: envolve dataLayer.push e history.pushState/replaceState de forma
// transparente (chama o original e devolve o mesmo resultado). Autocontida.
//
// PRIVACIDADE: os valores ficam na página. Só saem nome do evento, nomes dos
// campos, tipos, quantidade de itens e o código da moeda.
export function observeDataLayer(binding) {
  if (window.__acJourney) return;
  const send = window[binding];
  if (typeof send !== "function") return;

  // Nome com cara de dado pessoal (e-mail, sequência longa de dígitos) é omitido.
  const safeName = (v) =>
    typeof v === "string" && /^[A-Za-z0-9_.\-:]{1,50}$/.test(v) && !/\d{4,}/.test(v) && !/[A-Za-z]{2,}-\d{2,}/.test(v)
      ? v : "[nome omitido]";
  const typeOf = (v) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);
  const fields = (object, into) => {
    for (const key of Object.keys(object).slice(0, 60)) {
      if (key === "event" || key === "ecommerce" || key === "items" || key.startsWith("gtm.")) continue;
      into[safeName(key)] = typeOf(object[key]);
    }
  };

  const summarize = (entry) => {
    if (!entry || typeof entry !== "object") return null;
    let name, params, source;
    if (typeof entry[0] === "string" && typeof entry.length === "number") {
      // gtag() empurra o objeto "arguments".
      if (entry[0] !== "event") return null;
      [name, params, source] = [entry[1], entry[2] ?? {}, "gtag"];
    } else {
      if (entry.ecommerce === null && !entry.event) return { clear: true };
      if (typeof entry.event !== "string" || entry.event.startsWith("gtm.")) return null;
      [name, params, source] = [entry.event, entry, "dataLayer"];
    }
    const ecommerce = params.ecommerce && typeof params.ecommerce === "object" ? params.ecommerce : null;
    const out = { name: safeName(name), source, params: {}, items: null, itemFields: [], currency: "" };
    fields(params, out.params);
    if (ecommerce) fields(ecommerce, out.params);
    const items = ecommerce?.items ?? params.items;
    if (Array.isArray(items)) {
      out.params.items = "array";
      out.items = items.length;
      out.itemFields = [...new Set(items.slice(0, 20).flatMap((i) => (i && typeof i === "object" ? Object.keys(i) : [])))]
        .slice(0, 30).map(safeName);
    }
    const currency = ecommerce?.currency ?? params.currency;
    if (typeof currency === "string" && /^[A-Z]{3}$/.test(currency)) out.currency = currency;
    return out;
  };

  // Posição lida por array: cobre o site recriar o dataLayer.
  const read = new WeakMap();
  const state = { stopped: false };
  const hooked = new WeakMap(); // array -> o push que instalamos
  // Sem isto, o evento disparado logo antes de trocar de página se perde. Se o
  // GTM trocar o push depois, o dele chama o nosso; se não chamar, a leitura
  // periódica ainda pega.
  const hook = (layer) => {
    if (hooked.get(layer) === layer.push) return; // trocaram o push: envolve de novo
    const original = layer.push;
    try {
      layer.push = function (...args) {
        const result = original.apply(this, args);
        try { scan("push"); } catch { /* a observação nunca quebra o site */ }
        return result;
      };
      hooked.set(layer, layer.push);
    } catch { /* array congelado: fica só a leitura periódica */ }
  };
  const scan = (via) => {
    if (state.stopped) return;
    let layer;
    try { layer = window.dataLayer; } catch { return; }
    if (!Array.isArray(layer)) return;
    hook(layer);
    let from = read.get(layer) ?? 0;
    if (from > layer.length) from = 0;
    const to = layer.length;
    read.set(layer, to); // antes de enviar: um push durante o envio não repete
    for (let i = from; i < to; i++) {
      let summary = null;
      try { summary = summarize(layer[i]); } catch { /* getter do site que lança */ }
      // O endereço cru vai só até o gravador, que o mascara antes de guardar.
      const route = /^#!?\//.test(location.hash) ? location.hash.split("?")[0] : "";
      if (summary) send(JSON.stringify({ ...summary, via, url: location.origin + location.pathname + route }));
    }
  };
  // Em SPA, o que está pendente é lido ANTES de o endereço mudar.
  const restore = [];
  for (const method of ["pushState", "replaceState"]) {
    const original = history[method];
    const wrapped = function (...args) {
      try { scan("route"); } catch { /* a observação nunca quebra o site */ }
      return original.apply(this, args);
    };
    history[method] = wrapped;
    restore.push(() => { if (history[method] === wrapped) history[method] = original; });
  }
  const timer = setInterval(() => scan("poll"), 200);
  addEventListener("pagehide", () => scan("pagehide"));
  window.__acJourney = {
    scan,
    stop() {
      state.stopped = true;
      clearInterval(timer);
      restore.forEach((undo) => undo());
      delete window.__acJourney;
    },
  };
  scan("start");
}
