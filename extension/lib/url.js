// Saneamento de endereços antes de qualquer saída. A jornada usa uma regra mais
// estrita (journey.js: só nomes de etapa). Aqui o slug de conteúdo fica, porque
// é útil para CRO; sai o que tem cara de identificador ou está em área pessoal.
const PERSONAL_AREA = /^(rastreio|rastreamento|tracking|track|checkout|account|conta|minha-conta|my-account|pedidos?|orders?|orderplaced|order-placed|profile|perfil|reset|reset-password|recover|recuperar-senha|token|auth|login|convite|invite|unsubscribe)$/i;
const SAFE_STEP = /^(p|cart|carrinho|sacola|checkout|email|profile|shipping|payment|orderplaced|login|pedidos?|orders?|account|conta)$/i;

const decode = (part) => {
  try { return decodeURIComponent(part); } catch { return part; }
};

// "@" no começo é nome de canal (@loja); no meio é e-mail (inclusive sem domínio).
// "logo@2x.png" é nome de arquivo.
const email = (text) => text.slice(1).includes("@") && !/^[^@]+@\dx(\.[a-z0-9]+)?$/i.test(text);

// Número de produto logo após um marcador conhecido (/dp/, /p/): ASIN, ISBN ou
// até 9 dígitos. Onze dígitos (CPF) e áreas pessoais ficam de fora.
const PRODUCT_MARKER = /^(dp|p|produto|product|item)$/i;
const PRODUCT_NUMBER = /^([A-Z0-9]{10}|\d{13}|\d{5,9})$/i;

const identifier = (text) =>
  email(text) ||
  /\d{5,}/.test(text) ||
  /\d{3}\.?\d{3}\.?\d{3}-?\d{2}/.test(text) ||
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(text) ||
  /[0-9a-f]{20,}/i.test(text) ||
  (text.length >= 32 && !/[-_.]/.test(text));

function maskPath(path) {
  let personal = false;
  let previous = "";
  return path.split("/").map((part) => {
    if (!part) return part;
    const text = decode(part);
    const product = !personal && PRODUCT_MARKER.test(previous) && PRODUCT_NUMBER.test(text);
    previous = text;
    const hide = (!product && identifier(text)) || (personal && !SAFE_STEP.test(text));
    if (PERSONAL_AREA.test(text)) personal = true;
    return hide ? "[página]" : part;
  }).join("/");
}

// Aceita endereço absoluto, caminho começando com "/" ou âncora simples.
export function scrubPage(value) {
  const text = String(value ?? "");
  if (!text) return "";
  if (text.startsWith("#") && !text.startsWith("#/")) return /^#[A-Za-z][A-Za-z0-9_-]{0,30}$/.test(text) && !identifier(text) ? text : "";
  if (text === "mailto:" || text === "tel:") return text;
  const relative = text.startsWith("/") || text.startsWith("#/");
  let url;
  try { url = new URL(text, relative ? "https://relativo.invalid" : undefined); } catch { return ""; }
  if (!/^https?:$/.test(url.protocol)) return "";
  const route = url.hash.match(/^#!?\/([^?]*)/);
  const anchor = /^#[A-Za-z][A-Za-z0-9_-]{0,30}$/.test(url.hash) && !identifier(url.hash) ? url.hash : "";
  const hash = route ? `#/${maskPath(route[1])}` : anchor;
  return (relative ? "" : url.origin) + maskPath(url.pathname) + hash;
}

// Imagem e ícone: o endereço precisa continuar abrindo (CDNs usam IDs numéricos).
export function scrubAsset(value) {
  let url;
  try { url = new URL(String(value ?? "")); } catch { return ""; }
  if (!/^https?:$/.test(url.protocol)) return "";
  const path = url.pathname.split("/").map((part) => {
    const text = decode(part);
    return email(text) || /\d{3}\.\d{3}\.\d{3}-\d{2}/.test(text) ? "[removido]" : part;
  }).join("/");
  return url.origin + path;
}

// Aplica a regra certa ao resultado de cada coletor, antes de formatar.
export const scrub = {
  design: (d) => ({ ...d, url: scrubPage(d.url) }),
  stack: (raw) => ({ ...raw, url: scrubPage(raw.url) }),
  images: (r) => ({ ...r, list: r.list.map((i) => ({ ...i, url: scrubAsset(i.url) })) }),
  copy: (c) => ({ ...c, ctas: c.ctas.map((a) => ({ ...a, destination: scrubPage(a.destination) })) }),
  menus: (r) => {
    const walk = (items) => items.map((i) => ({ ...i, path: scrubPage(i.path), children: walk(i.children) }));
    return { ...r, menus: r.menus.map((m) => ({ ...m, items: walk(m.items) })) };
  },
  brand: (b) => ({
    ...b,
    declaredLogo: scrubAsset(b.declaredLogo),
    logos: b.logos.map((l) => ({ ...l, url: scrubAsset(l.url) })),
    icons: b.icons.map((i) => ({ ...i, url: scrubAsset(i.url) })),
  }),
};
