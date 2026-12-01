// collectDesign roda DENTRO da página: precisa ser autocontida.
export function collectDesign() {
  const MAX = 5000;
  const counts = {};
  const add = (group, key) => {
    const g = (counts[group] ??= new Map());
    g.set(key, (g.get(key) ?? 0) + 1);
  };
  const visible = (el, s) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.opacity !== "0";
  };
  // O canvas converte qualquer cor CSS (rgb, oklch, color()) para pixel.
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const cache = new Map();
  const toHex = (c) => {
    if (cache.has(c)) return cache.get(c);
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = "#000";
    ctx.fillStyle = c;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    const base = "#" + [r, g, b].map((x) => x.toString(16).padStart(2, "0")).join("").toUpperCase();
    const hex = a === 0 ? null : a === 255 ? base : `${base} ${Math.round((a / 255) * 100)}%`;
    cache.set(c, hex);
    return hex;
  };
  const transparent = (c) => toHex(c) === null;
  // Camadas de sombra são separadas por vírgulas fora dos parênteses.
  const cleanShadow = (value) =>
    value
      .split(/,(?![^(]*\))/)
      .map((layer) => layer.trim())
      .filter((layer) => {
        const color = layer.match(/^[a-z-]+\([^)]*\)/i)?.[0];
        return !color || !transparent(color);
      })
      .map((layer) => layer.replace(/^[a-z-]+\([^)]*\)/i, (color) => toHex(color)))
      .join(", ");
  // "Marca": cor com saturação visível; branco, preto e cinza ficam de fora.
  const chromatic = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    return Math.max(r, g, b) - Math.min(r, g, b) > 40;
  };

  const all = document.body ? [document.body, ...document.body.querySelectorAll("*")] : [];
  const buttons = new Map();
  let seen = 0;
  for (const el of all.slice(0, MAX)) {
    const s = getComputedStyle(el);
    if (!visible(el, s)) continue;
    seen++;
    if ([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) {
      add("textColors", toHex(s.color) ?? "transparente");
      add("typography", `${s.fontFamily.split(",")[0].replace(/["']/g, "")} ${s.fontSize}/${s.lineHeight} peso ${s.fontWeight}`);
    }
    if (!transparent(s.backgroundColor)) add("backgrounds", toHex(s.backgroundColor));
    if (parseFloat(s.borderTopWidth) > 0 && s.borderTopStyle !== "none") {
      if (!transparent(s.borderTopColor)) add("borders", toHex(s.borderTopColor));
    }
    if (s.borderTopLeftRadius !== "0px") add("radius", s.borderTopLeftRadius);
    const shadow = s.boxShadow === "none" ? "" : cleanShadow(s.boxShadow);
    if (shadow) add("shadows", shadow);
    for (const v of [s.paddingTop, s.paddingLeft, s.rowGap, s.columnGap, s.marginBottom]) {
      if (/px$/.test(v) && parseFloat(v) > 0) add("spacing", v);
    }
    const looksButton =
      el.matches("button, [role=button], input[type=submit], input[type=button]") ||
      (el.matches("a") && !transparent(s.backgroundColor) && parseFloat(s.paddingLeft) >= 8);
    if (looksButton) {
      const background = toHex(s.backgroundColor);
      if (background && chromatic(background)) add("brandButtons", background);
      const sig = `fundo ${background ?? "transparente"}; texto ${toHex(s.color)}; raio ${s.borderTopLeftRadius}; padding ${s.paddingTop} ${s.paddingLeft}; ${s.fontSize} peso ${s.fontWeight}`;
      const b = buttons.get(sig) ?? { count: 0, example: (el.innerText || el.getAttribute("aria-label") || "").trim().slice(0, 40) };
      b.count++;
      buttons.set(sig, b);
    }
  }

  const root = getComputedStyle(document.documentElement);
  const variables = [...root]
    .filter((p) => p.startsWith("--"))
    .map((p) => [p, root.getPropertyValue(p).trim().slice(0, 80)]);

  const top = (map, n) => [...(map ?? [])].sort((a, b) => b[1] - a[1]).slice(0, n);
  const limits = { textColors: 10, backgrounds: 10, borders: 6, typography: 12, radius: 6, shadows: 5, spacing: 12 };
  return {
    url: location.origin + location.pathname,
    elements: { total: all.length, analyzed: Math.min(all.length, MAX), visible: seen },
    groups: Object.fromEntries(Object.entries(limits).map(([k, n]) => [k, top(counts[k], n)])),
    brandCandidates: top(counts.brandButtons, 3),
    buttons: [...buttons].sort((a, b) => b[1].count - a[1].count).slice(0, 8),
    variables: variables.slice(0, 80),
    variablesTotal: variables.length,
  };
}

const TITLES = {
  textColors: "Cores de texto",
  backgrounds: "Fundos",
  borders: "Bordas",
  typography: "Tipografia",
  radius: "Raios",
  shadows: "Sombras",
  spacing: "Espaçamentos",
};

export function formatDesign(d) {
  const out = [`# Design (rascunho de uma página)`, ``, `Fonte: ${d.url}`];
  out.push(`Elementos: ${d.elements.visible} visíveis, ${d.elements.analyzed} de ${d.elements.total} analisados.`);
  if (d.elements.analyzed < d.elements.total) out.push(`**Cortado:** a página passou do limite de elementos.`);
  out.push(`O número entre parênteses é quantas vezes o valor apareceu.`);
  out.push(``, `## Candidatas a cor principal`);
  if (d.brandCandidates.length) {
    out.push(`Palpite pelo fundo de botões coloridos. Confirme com a marca.`);
    out.push(...d.brandCandidates.map(([v, n]) => `- ${v} (${n} botões)`));
  } else {
    out.push(`Nenhum botão com fundo colorido nesta página.`);
  }
  for (const [key, title] of Object.entries(TITLES)) {
    if (!d.groups[key]?.length) continue;
    out.push(``, `## ${title}`, ...d.groups[key].map(([v, n]) => `- ${v} (${n})`));
  }
  if (d.buttons.length) {
    out.push(``, `## Botões`, ...d.buttons.map(([sig, b]) => `- "${b.example}" (${b.count}): ${sig}`));
  }
  if (d.variables.length) {
    out.push(``, `## Variáveis CSS (${d.variables.length} de ${d.variablesTotal})`);
    out.push(...d.variables.map(([k, v]) => `- ${k}: ${v}`));
  }
  return out.join("\n") + "\n";
}
