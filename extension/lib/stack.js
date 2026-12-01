// Detecta plataforma e ferramentas de uma página. Assinaturas próprias.
//
// collectStack roda no CONTEXTO DA PÁGINA (world: MAIN), para ver variáveis
// globais. Tudo que ela devolve vem da página: é dado não confiável. Não lê
// valores de cookies nem de variáveis, e os endereços saem sem query.

export const SIGNATURES = [
  // [categoria, nome, { globals, cookies (nome), generator, e os endereços de script/link:
  //   hosts: só o NOME DO SERVIDOR; paths: só o CAMINHO; urls: servidor+caminho, ancorado no início }]
  // Servidor e caminho nunca se misturam: um arquivo do próprio site chamado
  // "nuvemshop.com.png" não faz a loja parecer Nuvemshop.
  ["Plataforma", "VTEX", { globals: ["vtex", "vtexjs", "__RUNTIME__"], hosts: /vtexassets\.com$|vteximg\.com\.br$|vtexcommercestable|\.vtex\.com(\.br)?$/, cookies: /^(VtexRCMacIdv7|VtexRCSessionIdv7|vtex_session|vtex_segment|checkout\.vtex\.com)/, generator: /vtex/i }],
  ["Plataforma", "Shopify", { globals: ["Shopify"], hosts: /^cdn\.shopify\.com$/, paths: /\/cdn\/shop\//, cookies: /^_shopify_/, generator: /shopify/i }],
  ["Plataforma", "Nuvemshop", { hosts: /(tiendanube|nuvemshop|mitiendanube)\.com$|\.nuvemcdn\.|^dcdn\.mitiendanube/, generator: /nuvemshop|tiendanube/i }],
  ["Plataforma", "Magento", { globals: ["Magento"], paths: /\/static\/(version\d+\/)?frontend\//, cookies: /^(mage-|X-Magento-)/, generator: /magento/i }],
  ["Plataforma", "WooCommerce", { globals: ["woocommerce_params", "wc_add_to_cart_params"], paths: /\/plugins\/woocommerce\//, cookies: /^woocommerce_/, generator: /woocommerce/i }],
  ["Plataforma", "Tray", { hosts: /\.tcdn\.com\.br$|traycorp|\.tray\.com\.br$/ }],
  ["Plataforma", "Loja Integrada", { globals: ["LOJA_ID"], hosts: /^cdn\.awsli\.com\.br$|lojaintegrada\.com\.br$/ }],
  ["Plataforma", "Wake", { hosts: /fbitsstatic\.net$|\.fbits\.net$/ }],

  ["Mensuração", "Google Tag Manager", { globals: ["google_tag_manager"], urls: /^(www\.)?googletagmanager\.com\/gtm\.js/ }],
  ["Mensuração", "Google Analytics 4", { urls: /^(www\.)?googletagmanager\.com\/gtag\/js|^(www\.)?google-analytics\.com\/g\//, cookies: /^_ga_/ }],
  ["Mensuração", "Google Ads", { hosts: /(^|\.)googleadservices\.com$|^googleads\.g\.doubleclick\.net$/, paths: /\/pagead\/conversion/, cookies: /^_gcl_au/ }],
  ["Mensuração", "Meta Pixel", { globals: ["fbq"], urls: /^connect\.facebook\.net\/.+\/fbevents\.js/, cookies: /^_fbp/ }],
  ["Mensuração", "TikTok Pixel", { globals: ["ttq"], hosts: /^analytics\.tiktok\.com$/, cookies: /^_ttp/ }],

  ["Testes A/B", "VWO", { globals: ["_vwo_code", "VWO"], hosts: /visualwebsiteoptimizer\.com$/, cookies: /^_vwo_/ }],
  ["Testes A/B", "Optimizely", { globals: ["optimizely"], hosts: /^cdn\.optimizely\.com$/, cookies: /^optimizely/ }],
  ["Testes A/B", "AB Tasty", { globals: ["ABTasty"], hosts: /abtasty\.com$/, cookies: /^ABTasty/ }],

  ["Comportamento", "Microsoft Clarity", { globals: ["clarity"], hosts: /(^|\.)clarity\.ms$/, cookies: /^_clck|^_clsk/ }],
  ["Comportamento", "Hotjar", { globals: ["hj", "_hjSettings"], hosts: /^(static|script)\.hotjar\.com$/, cookies: /^_hj/ }],
  ["Comportamento", "PostHog", { globals: ["posthog"], hosts: /(^|\.)posthog\.com$/, paths: /\/ingest\/static\/(array|recorder)/, cookies: /^ph_/ }],
  ["Comportamento", "Amplitude", { globals: ["amplitude"], hosts: /^cdn\.amplitude\.com$/, cookies: /^AMP_/ }],

  ["Consentimento", "OneTrust", { globals: ["OneTrust"], hosts: /^cdn\.cookielaw\.org$|onetrust\.com$/, cookies: /^OptanonConsent/ }],
  ["Consentimento", "Cookiebot", { globals: ["Cookiebot"], hosts: /^consent\.cookiebot\.com$/, cookies: /^CookieConsent$/ }],
  ["Consentimento", "AdOpt", { hosts: /goadopt\.io$/ }],

  ["Base técnica", "Next.js", { globals: ["__NEXT_DATA__", "__next_f", "next"], paths: /\/_next\/static\// }],
];

/** O endereço bate com a assinatura? Servidor, caminho e servidor+caminho são testados separadamente. */
export function addressMatches(signature, address) {
  let url;
  try { url = new URL(address); } catch { return false; }
  return Boolean(
    signature.hosts?.test(url.hostname) || signature.paths?.test(url.pathname) || signature.urls?.test(url.hostname + url.pathname),
  );
}

export function collectStack(globalNames) {
  const addresses = new Set();
  const ids = new Set();
  const raw = [
    ...[...document.scripts].map((s) => s.src),
    ...[...document.querySelectorAll("link[href]")].map((l) => l.href),
    ...performance.getEntriesByType("resource").map((e) => e.name),
  ];
  for (const value of raw.slice(0, 3000)) {
    if (!value) continue;
    let url;
    try { url = new URL(value, location.href); } catch { continue; }
    if (!/^https?:$/.test(url.protocol)) continue;
    // Só os IDs públicos de medição saem da query; o resto dela é descartado.
    if (/googletagmanager\.com$/.test(url.hostname)) {
      const id = url.searchParams.get("id") ?? "";
      if (/^(GTM|G|AW)-[A-Z0-9]{4,14}$/.test(id)) ids.add(id);
    }
    addresses.add(url.origin + url.pathname);
  }
  try {
    for (const key of Object.keys(window.google_tag_manager ?? {})) {
      if (/^(GTM|G|AW)-[A-Z0-9]{4,14}$/.test(key)) ids.add(key);
    }
  } catch { /* a página pode barrar o acesso */ }
  const globals = globalNames.filter((name) => {
    try { return window[name] !== undefined && !(window[name] instanceof Element) && !(window[name] instanceof HTMLCollection); }
    catch { return false; }
  });
  let cookies = [];
  try { cookies = document.cookie.split(";").map((c) => c.split("=")[0].trim()).filter(Boolean); } catch { /* sandbox */ }
  return {
    url: location.origin + location.pathname,
    generator: String(document.querySelector('meta[name="generator"]')?.content ?? "").slice(0, 80),
    addresses: [...addresses].slice(0, 1500), globals, cookies: cookies.slice(0, 200), ids: [...ids].slice(0, 20),
  };
}

export const globalNames = () => [...new Set(SIGNATURES.flatMap(([, , s]) => s.globals ?? []))];

const ID_OWNER = { "GTM-": "Google Tag Manager", "G-": "Google Analytics 4", "AW-": "Google Ads" };

export function resolveStack(raw) {
  const found = [];
  for (const [category, name, signature] of SIGNATURES) {
    const evidence = [];
    const global = (signature.globals ?? []).find((g) => raw.globals.includes(g));
    if (global) evidence.push(["global", `variável ${global}`]);
    const address = raw.addresses.find((a) => addressMatches(signature, a));
    if (address) evidence.push(["recurso", `recurso de ${new URL(address).hostname}`]);
    const cookie = signature.cookies && raw.cookies.find((c) => signature.cookies.test(c));
    if (cookie) evidence.push(["cookie", `cookie com nome conhecido`]);
    if (signature.generator?.test(raw.generator)) evidence.push(["generator", "meta generator"]);
    const ids = raw.ids.filter((id) => Object.entries(ID_OWNER).some(([prefix, owner]) => owner === name && id.startsWith(prefix)));
    if (ids.length) evidence.push(["id", "ID de medição"]);
    if (!evidence.length) continue;
    const kinds = new Set(evidence.map(([kind]) => kind));
    // Um cookie sozinho pode ser sobra; um sinal só é "média".
    const confidence = kinds.size > 1 ? "alta" : kinds.has("cookie") ? "baixa" : "média";
    found.push({ category, name, confidence, ids, evidence: evidence.map(([, text]) => text) });
  }
  return { url: raw.url, found };
}

export function formatStack({ url, found }) {
  const out = [`# Contexto da página`, ``, `Fonte: ${url}`];
  const categories = [...new Set(SIGNATURES.map(([category]) => category))];
  for (const category of categories) {
    const items = found.filter((f) => f.category === category);
    if (!items.length) {
      if (category === "Plataforma") out.push(``, `## Plataforma`, `Nenhuma das conhecidas foi identificada.`);
      continue;
    }
    out.push(``, `## ${category}`);
    out.push(...items.map((f) => `- ${f.name}${f.ids.length ? ` (${f.ids.join(", ")})` : ""}: confiança ${f.confidence}; ${f.evidence.join(", ")}`));
    if (category === "Plataforma" && items.length > 1) out.push(`Mais de uma plataforma: pode haver loja e blog separados, ou um sinal ser de integração.`);
  }
  out.push(``, `Não detectar não prova ausência: há ferramentas no servidor, e outras só carregam após o consentimento ou em certas páginas.`);
  return out.join("\n") + "\n";
}
