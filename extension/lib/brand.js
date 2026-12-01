// Brand detect: quem é a marca, com a evidência de cada resposta.
// collectBrand roda DENTRO da página (autocontida) e só junta sinais.
// resolveBrand e formatBrand são puras. Nenhum arquivo do site é baixado.
export function collectBrand() {
  const oneLine = (v) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const toHex = (c) => {
    if (!c || !CSS.supports("color", c) || /^(none|inherit|initial|unset|currentcolor)$/i.test(c)) return null;
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = c;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    return a < 255 ? null : "#" + [r, g, b].map((x) => x.toString(16).padStart(2, "0")).join("").toUpperCase();
  };
  // Só endereço http(s), sem query nem fragmento. data: e blob: ficam de fora.
  const assetUrl = (v) => {
    try {
      const u = new URL(v, location.href);
      return /^https?:$/.test(u.protocol) ? u.origin + u.pathname : "";
    } catch {
      return "";
    }
  };
  const meta = (sel) => oneLine(document.querySelector(sel)?.content);

  // JSON-LD: só nome e logo. Contatos e pessoas não são lidos.
  const organizations = [];
  for (const script of [...document.querySelectorAll('script[type="application/ld+json"]')].slice(0, 20)) {
    let data;
    try { data = JSON.parse(script.textContent); } catch { continue; }
    const queue = [data];
    for (let i = 0; i < queue.length && i < 200; i++) {
      const item = queue[i];
      if (Array.isArray(item)) { queue.push(...item); continue; }
      if (!item || typeof item !== "object") continue;
      if (item["@graph"]) queue.push(item["@graph"]);
      if (item.publisher) queue.push(item.publisher);
      if (/Organization|Store|Brand|LocalBusiness|Corporation/.test([item["@type"]].flat().join())) {
        const logo = typeof item.logo === "string" ? item.logo : item.logo?.url;
        organizations.push({ name: oneLine(item.name), logo: logo ? assetUrl(logo) : "" });
      }
    }
  }

  // Logo no topo: imagem ou svg dentro do link da home, ou com "logo" no nome.
  const isHome = (a) => a && a.origin === location.origin && a.pathname === "/";
  const logos = [];
  const logoColors = new Map();
  for (const el of [...document.querySelectorAll("header img, header svg, nav img, nav svg, a img, a svg")].slice(0, 300)) {
    const r = el.getBoundingClientRect();
    // No cabeçalho vale mesmo com a página rolada (cabeçalho fixo).
    const inHeader = el.closest("header, [role=banner]");
    if (r.width < 16 || r.height < 12 || (!inHeader && r.top + scrollY > 200)) continue;
    const link = el.closest("a");
    const label = oneLine(el.getAttribute("alt") || el.getAttribute("aria-label") || link?.getAttribute("aria-label"));
    const named = /logo|brand|marca/i.test(`${el.getAttribute("class")} ${el.id} ${el.getAttribute("src")} ${label} ${link?.className}`);
    if (!isHome(link) && !named) continue;
    if (!named && r.width < 24) continue; // ícone solto no link da home não é logo
    const svg = el.tagName.toLowerCase() === "svg";
    // Só entra no pedido de imagens (capture_assets); não vai no JSON da visão geral.
    // XML de verdade (com xmlns): como arquivo solto, o SVG do HTML não abre como imagem.
    const markup = svg ? new XMLSerializer().serializeToString(el).slice(0, 30_000) : "";
    let hash = 0x811c9dc5;
    for (const ch of markup) hash = Math.imul(hash ^ ch.charCodeAt(0), 0x01000193) >>> 0;
    logos.push({
      kind: svg ? "svg no código da página" : "imagem",
      url: svg ? "" : assetUrl(el.currentSrc || el.src),
      // O Chrome só acha o recurso pelo endereço exato. Usado só em capture_assets, nunca emitido.
      rawUrl: svg ? "" : el.currentSrc || el.src,
      ref: svg ? `svg:${hash.toString(16)}` : "", svg: markup.length < 30_000 ? markup : "",
      label, home: isHome(link), named,
      size: `${Math.round(r.width)}×${Math.round(r.height)}`,
    });
    if (svg) {
      for (const part of [el, ...el.querySelectorAll("path,rect,circle,polygon")].slice(0, 60)) {
        const color = toHex(getComputedStyle(part).fill);
        if (color) logoColors.set(color, (logoColors.get(color) ?? 0) + 1);
      }
    }
    if (logos.length >= 4) break;
  }

  const icons = [...document.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"]')]
    .map((l) => ({ rel: l.rel, url: assetUrl(l.href), rawUrl: l.href })).filter((i) => i.url).slice(0, 4);

  const root = getComputedStyle(document.documentElement);
  // --accent fica de fora de propósito: em vários kits ele é um cinza de interface.
  const declared = [...root]
    .filter((p) => /^--(?:color-)?(?:brand|primary|brand-primary|primary-brand)(?:-color)?$/i.test(p))
    .map((p) => ({ name: p, color: toHex(root.getPropertyValue(p).trim()) }))
    .filter((v) => v.color).slice(0, 12);

  const buttons = new Map();
  for (const el of [...document.querySelectorAll("button, a, [role=button], input[type=submit]")].slice(0, 600)) {
    const r = el.getBoundingClientRect();
    if (r.width < 40 || r.height < 20 || r.height > 96) continue;
    const color = toHex(getComputedStyle(el).backgroundColor);
    if (color) buttons.set(color, (buttons.get(color) ?? 0) + 1);
  }

  // Fonte por função, medida pelo texto que cada uma cobre.
  const roles = {};
  for (const [role, selector] of Object.entries({ "títulos": "h1, h2, h3", texto: "p, li", "botões": "button, [role=button]", "código": "code, pre" })) {
    const weight = new Map();
    for (const el of [...document.querySelectorAll(selector)].slice(0, 400)) {
      const length = el.textContent.trim().length;
      if (!length || !el.getClientRects().length) continue;
      const family = oneLine(getComputedStyle(el).fontFamily.split(",")[0].replace(/["']/g, ""));
      weight.set(family, (weight.get(family) ?? 0) + length);
    }
    const [first] = [...weight].sort((a, b) => b[1] - a[1]);
    if (first) roles[role] = first[0];
  }

  return {
    host: location.hostname.replace(/^www\./, ""),
    names: {
      jsonld: organizations.map((o) => o.name).find(Boolean) ?? "",
      siteName: meta('meta[property="og:site_name"]'),
      appName: meta('meta[name="application-name"]'),
      logoLabel: logos.map((l) => l.label).find(Boolean) ?? "",
      title: oneLine(document.title),
    },
    declaredLogo: organizations.map((o) => o.logo).find(Boolean) ?? "",
    logos, icons, declared,
    themeColor: toHex(meta('meta[name="theme-color"]')),
    logoColors: [...logoColors].sort((a, b) => b[1] - a[1]).slice(0, 5),
    buttonColors: [...buttons].sort((a, b) => b[1] - a[1]).slice(0, 8),
    roles,
  };
}

const bare = (v) => v.normalize("NFD").replace(/[^a-z0-9]/gi, "").toLowerCase();
const isNeutral = (hex) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return Math.max(...c) - Math.min(...c) <= 40;
};

const cleanLabel = (label) => {
  const name = label.replace(/^logo(tipo)?\s+(da |do |de )?|\s*[—–|-]\s*(início|home|página inicial).*$/gi, "");
  return /\b(voltar|ir para|acessar|go to|back to|home ?page|p[aá]gina inicial)\b/i.test(name) ? "" : name;
};

function resolveName({ names, host }) {
  const sources = [
    ["dados estruturados", names.jsonld, 4], ["og:site_name", names.siteName, 3], ["application-name", names.appName, 2],
    // "Voltar para a Homepage" é a ação do link, não o nome da marca.
    ["rótulo do logo", cleanLabel(names.logoLabel), 2],
    // Do título, só o trecho que bate com o domínio.
    ["título da página", names.title.split(/\s*[|—–:·]\s*|\s+-\s+/).find((p) => bare(p).length > 2 && bare(host).includes(bare(p))) ?? "", 2],
  ].filter(([, value]) => value);
  const found = new Map();
  for (const [source, value, weight] of sources) {
    const entry = found.get(bare(value)) ?? { value, score: 0, evidence: [] };
    entry.score += weight;
    entry.evidence.push(source);
    found.set(bare(value), entry);
  }
  const [best, ...rest] = [...found.values()].sort((a, b) => b.score - a.score);
  if (!best) return { value: host, evidence: ["domínio"], confidence: "baixa", alternatives: [] };
  return { value: best.value, evidence: best.evidence, confidence: best.evidence.length > 1 ? "alta" : "média", alternatives: rest.map((r) => r.value) };
}

// Cada fonte independente soma pontos. Cinza, preto e branco só entram quando a
// marca os declara (variável, theme-color ou logo): botão neutro não é sinal.
function resolveColor({ declared, themeColor, logoColors, buttonColors }) {
  const found = new Map();
  const add = (color, source, points, detail) => {
    const entry = found.get(color) ?? { color, score: 0, sources: new Set(), evidence: [] };
    entry.score += points;
    entry.sources.add(source);
    entry.evidence.push(detail);
    found.set(color, entry);
  };
  const names = new Map();
  for (const v of declared) names.set(v.color, [...(names.get(v.color) ?? []), v.name]);
  for (const [color, list] of names) add(color, "variável", 3, `variável ${list.slice(0, 3).join(", ")}`);
  logoColors.slice(0, 3).forEach(([color]) => add(color, "logo", isNeutral(color) ? 1 : 3, "cor do logo"));
  if (themeColor) add(themeColor, "theme-color", isNeutral(themeColor) ? 1 : 2, "meta theme-color");
  const top = buttonColors.find(([color]) => !isNeutral(color));
  if (top) add(top[0], "botões", 3, `fundo de ${top[1]} ${top[1] === 1 ? "botão" : "botões"}`);

  return [...found.values()]
    // Neutro com um sinal só (ex.: branco do desenho do logo) não é evidência.
    .filter(({ color, sources }) => !isNeutral(color) || sources.has("variável") || sources.size > 1)
    .sort((a, b) => b.sources.size - a.sources.size || isNeutral(a.color) - isNeutral(b.color) || b.score - a.score)
    .slice(0, 3)
    .map(({ color, sources, evidence }) => ({
      color, evidence, neutral: isNeutral(color),
      confidence: sources.size > 1 ? "alta" : sources.has("variável") ? "média" : "baixa",
    }));
}

export function resolveBrand(raw) {
  const page = [...raw.logos].sort((a, b) => b.home + b.named - (a.home + a.named));
  // O que está na página vem primeiro: o declarado pode ser a versão de outro tema.
  const logos = [
    ...page.slice(0, 2),
    ...(raw.declaredLogo && !page.some((l) => l.url === raw.declaredLogo) ? [{ kind: "declarado nos dados estruturados", url: raw.declaredLogo }] : []),
  ];
  return { name: resolveName(raw), colors: resolveColor(raw), logos, icons: raw.icons, roles: raw.roles };
}

export function formatBrand(brand) {
  const { name, colors, logos, icons, roles } = brand;
  const out = [`## Marca`, `Detectada por sinais da página. Confirme com a marca antes de usar.`, ``];
  out.push(`- Nome: ${name.value} (confiança ${name.confidence}: ${name.evidence.join(", ")})`);
  if (name.alternatives.length) out.push(`- Outros nomes vistos: ${name.alternatives.join(", ")}`);
  if (!colors.length) out.push(`- Cor principal: não identificada`);
  colors.forEach((c, i) =>
    out.push(`- ${i ? "Outra candidata" : "Cor principal"}: ${c.color}${c.neutral ? " (neutra)" : ""} (confiança ${c.confidence}: ${c.evidence.join("; ")})`));
  const where = (l) => [l.url || "sem endereço", l.size].filter(Boolean).join(", ");
  if (!logos.length) out.push(`- Logo: não identificado`);
  logos.forEach((l) => out.push(`- Logo (${l.kind}): ${where(l)}`));
  if (icons.length) out.push(`- Ícones do site: ${icons.map((i) => i.url).join(", ")}`);
  const fonts = Object.entries(roles).map(([role, family]) => `${role} ${family}`);
  if (fonts.length) out.push(`- Fontes por função: ${fonts.join("; ")}`);
  return out.join("\n") + "\n";
}
