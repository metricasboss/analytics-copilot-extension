// Componentes da página, por heurística (sem modelo). collectComponents roda
// DENTRO da página (autocontida). Dois caminhos: marcação semântica e blocos
// irmãos com a mesma estrutura, que se repetem.
export function collectComponents() {
  const oneLine = (v, n = 60) => {
    const s = String(v ?? "").replace(/\s+/g, " ").trim();
    return s.length > n ? s.slice(0, n) + "…" : s;
  };
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
  };
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const toHex = (c) => {
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = "#000";
    ctx.fillStyle = c;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    const base = "#" + [r, g, b].map((x) => x.toString(16).padStart(2, "0")).join("").toUpperCase();
    return a === 0 ? "" : a === 255 ? base : `${base} ${Math.round((a / 255) * 100)}%`;
  };
  const style = (el) => {
    const s = getComputedStyle(el);
    const radius = parseFloat(s.borderTopLeftRadius) >= 999 ? "full" : s.borderTopLeftRadius;
    return [
      toHex(s.backgroundColor) && `fundo ${toHex(s.backgroundColor)}`,
      parseFloat(s.borderTopWidth) > 0 && s.borderTopStyle !== "none" && `borda ${s.borderTopWidth} ${toHex(s.borderTopColor)}`,
      radius !== "0px" && `raio ${radius}`,
      s.padding !== "0px" && `padding ${s.padding}`,
      s.boxShadow !== "none" && "com sombra",
      /grid|flex/.test(s.display) && s.gap !== "normal" && `gap ${s.gap}`,
    ].filter(Boolean).join("; ");
  };

  // Seletor sugerido para GTM: prefere o que não muda a cada build.
  const quote = (v) => `"${v.replace(/["\\]/g, "\\$&")}"`;
  const generated = (v) =>
    /\d{3,}|^[:_]|[a-f0-9]{6,}|^(radix|headlessui|react-aria)/i.test(v) ||
    /_[\w-]+__(?=[\w-]*[A-Z0-9])[\w-]{4,8}$/.test(v) || // CSS Modules: styles_header__lseNO
    /^(sc|css|jsx|emotion)-[\w-]{4,}$/.test(v);
  const state = /^(is|has|was)-|^(active|open|closed|selected|current|visible|hidden|show|shown|in|out|loaded|loading|disabled|enabled|on|off)$/;
  const utility = /^(-|!|\[)|[:[\]/.()]|^(flex|grid|block|inline|hidden|relative|absolute|fixed|sticky|group|peer|container|border|rounded|shadow|truncate|antialiased|isolate|uppercase|italic|underline|static|table|contents|sr-only)$|^(inline|inset|whitespace|select|pointer|scroll|snap|p|m|w|h|min|max|gap|text|bg|border|rounded|shadow|font|items|justify|space|top|left|right|bottom|z|col|row|overflow|opacity|transition|duration|ease|leading|tracking|px|py|pt|pb|pl|pr|mx|my|mt|mb|ml|mr|size|shrink|grow|order|self|object|cursor|ring|outline|fill|stroke|animate|translate|scale|rotate|backdrop|line|aspect|divide|from|via|to)-/;
  const selectorOf = (el) => {
    for (const attr of ["data-testid", "data-test", "data-component", "data-slot", "data-gtm"]) {
      const value = el.getAttribute(attr);
      if (value) return { css: `[${attr}=${quote(value)}]`, basis: attr };
    }
    if (el.id && !generated(el.id)) return { css: `#${CSS.escape(el.id)}`, basis: "id" };
    const classes = [...el.classList].filter((c) => !utility.test(c) && !generated(c) && !state.test(c)).slice(0, 2);
    const tag = el.tagName.toLowerCase();
    if (classes.length) return { css: tag + classes.map((c) => "." + CSS.escape(c)).join(""), basis: "classe" };
    return null;
  };
  const withMatches = (selector) =>
    selector && { ...selector, matches: document.querySelectorAll(selector.css).length };

  const anatomy = (el) => {
    const has = (q) => el.querySelectorAll(q).length;
    return [
      has("img, picture, video") && "imagem",
      has("h1,h2,h3,h4,h5,h6") && "título",
      has("p") && "texto",
      /R\$\s?\d/.test(el.textContent) && "preço",
      has("button, [role=button], input[type=submit]") && "botão",
      has("a[href]") || el.matches("a[href]") ? "link" : "",
      has("svg") && "ícone",
      has("input, select, textarea") && "campo",
      has("li") && "lista",
    ].filter(Boolean);
  };

  const components = [];
  // Posição da primeira ocorrência, em coordenadas da página, para o recorte.
  const rectOf = (el) => {
    const r = el.getBoundingClientRect();
    return { x: Math.max(0, r.x + scrollX), y: Math.max(0, r.y + scrollY), width: r.width, height: r.height };
  };

  // 1. Semânticos
  const semantic = [
    ["Cabeçalho", "header, [role=banner]"], ["Navegação", "nav"], ["Rodapé", "footer, [role=contentinfo]"],
    ["Formulário", "form"], ["Tabela", "table:not([role=grid])"], ["Calendário", "[role=grid]"],
    ["Diálogo", "dialog[open], [role=dialog], [role=alertdialog]"], ["Abas", "[role=tablist]"],
    ["Expansível", "details, button[aria-expanded]"],
    ["Carrossel", "[aria-roledescription=carousel], .swiper, .slick-slider, .embla"],
    ["Campo de busca", "input[type=search], [role=search]"],
  ];
  for (const [name, selector] of semantic) {
    const items = [...document.querySelectorAll(selector)].filter(visible);
    if (!items.length) continue;
    const first = items[0];
    const fields = name === "Formulário" ? first.querySelectorAll("input:not([type=hidden]), select, textarea").length : 0;
    components.push({
      kind: "semântico", name, count: items.length, rect: rectOf(first), anatomy: anatomy(first), style: style(first),
      size: `${Math.round(first.getBoundingClientRect().width)}×${Math.round(first.getBoundingClientRect().height)}`,
      example: oneLine(first.querySelector("h1,h2,h3,h4,legend")?.textContent), fields,
      selector: withMatches(selectorOf(first)),
    });
  }

  // 2. Blocos repetidos: irmãos com a mesma estrutura de dois níveis.
  const shape = (el) =>
    el.tagName + "(" + [...el.children].slice(0, 8).map((c) => c.tagName + ":" + Math.min(c.children.length, 5)).join(",") + ")";
  const groups = new Map();
  const taken = [];
  for (const parent of [...document.querySelectorAll("body *")].slice(0, 5000)) {
    if (parent.children.length < 3 || parent.closest("svg, [role=grid], table, select")) continue;
    const same = new Map();
    for (const child of parent.children) {
      const r = child.getBoundingClientRect();
      if (r.width < 120 || r.height < 60 || !child.children.length) continue;
      const key = shape(child);
      same.set(key, [...(same.get(key) ?? []), child]);
    }
    for (const [key, items] of same) {
      if (items.length < 3 || taken.some((t) => t.contains(parent))) continue;
      taken.push(...items); // o que está dentro de um item não vira outro componente
      const parts = anatomy(items[0]);
      if (parts.length < 2) continue;
      const signature = key + "|" + parts.join();
      const group = groups.get(signature) ?? { items: [], parts };
      group.items.push(...items);
      groups.set(signature, group);
    }
  }
  const nameFor = (parts, el) => {
    const has = (p) => parts.includes(p);
    const r = el.getBoundingClientRect();
    if (r.width >= innerWidth * 0.95 && r.height >= 300) return "Seção da página";
    if (el.querySelector("blockquote") || /depoiment|testimonial/i.test(el.closest("section")?.id + " " + el.className)) return "Card de depoimento";
    if (has("preço")) return has("lista") ? "Card de plano ou preço" : "Card com preço";
    if (has("imagem") && has("título")) return "Card com imagem";
    if (has("título") && (has("botão") || has("link"))) return "Card com ação";
    if (has("título")) return "Card de destaque";
    return "Bloco repetido";
  };
  for (const { items, parts } of [...groups.values()].sort((a, b) => b.items.length - a.items.length).slice(0, 15)) {
    const first = items[0], r = first.getBoundingClientRect();
    components.push({
      kind: "repetido", name: nameFor(parts, first), count: items.length, rect: rectOf(first), anatomy: parts, style: style(first),
      size: `${Math.round(r.width)}×${Math.round(r.height)}`,
      example: oneLine(first.querySelector("h1,h2,h3,h4,h5,h6,strong,p")?.textContent), fields: 0,
      selector: withMatches(selectorOf(first)),
    });
  }
  return components;
}

// Um seletor que não pega exatamente as ocorrências precisa dizer isso.
export function describeSelector({ selector, count }) {
  if (!selector) return "Seletor: nada estável (sem data-*, id fixo ou classe própria)";
  const { css, basis, matches } = selector;
  if (matches === count) return `Seletor sugerido: \`${css}\` (por ${basis}; pega ${matches})`;
  const problem = matches < count ? `pega só ${matches} de ${count}` : `pega ${matches}, mais que as ${count} ocorrências`;
  return `Seletor impreciso: \`${css}\` (por ${basis}; ${problem}). Não use sem ajustar.`;
}

export function formatComponents(components) {
  if (!components.length) return "## Componentes\nNenhum identificado pela heurística.\n";
  const out = [
    `## Componentes (${components.length})`,
    `Reconhecidos por heurística: confira os nomes. Estilo, tamanho e exemplo são da primeira ocorrência. Teste o seletor antes de usar no GTM.`,
  ];
  for (const c of components) {
    out.push(``, `### ${c.name} (${c.count}×, ${c.kind})`);
    if (c.anatomy.length) out.push(`- Partes: ${c.anatomy.join(", ")}${c.fields ? ` (${c.fields} campos)` : ""}`);
    out.push(`- Tamanho: ${c.size}${c.style ? `. Estilo: ${c.style}` : ""}`);
    if (c.example) out.push(`- Exemplo: "${c.example}"`);
    out.push(`- ${describeSelector(c)}`);
  }
  return out.join("\n") + "\n";
}
