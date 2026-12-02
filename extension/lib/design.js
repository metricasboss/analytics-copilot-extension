// collectDesign roda DENTRO da página: precisa ser autocontida.
export function collectDesign() {
  const MAX = 5000;
  const counts = {};
  const add = (group, key) => {
    const g = (counts[group] ??= new Map());
    g.set(key, (g.get(key) ?? 0) + 1);
  };
  // Bloco no fluxo, com transição de opacidade, que ainda não apareceu: é a
  // animação de rolagem, e o design dele conta. Menu ou modal fechado não passa.
  const awaitsScroll = (el) => {
    let found = false;
    for (let node = el; node; node = node.parentElement) {
      const s = getComputedStyle(node);
      if (node.getAttribute("aria-hidden") === "true" || node.inert) return false;
      if (s.opacity !== "0") continue;
      const inFlow = s.position === "static" || s.position === "relative";
      // Sem transição o navegador informa "all" com duração 0: exigir duração.
      const animates = /\b(opacity|all)\b/.test(s.transitionProperty) && s.transitionDuration.split(",").some((d) => parseFloat(d) > 0);
      if (!inFlow || !animates) return false;
      found = true;
    }
    if (found) pendingReveal++;
    return found;
  };
  let pendingReveal = 0;
  const visible = (el, s) => {
    const r = el.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0) || !el.checkVisibility({ visibilityProperty: true })) return false;
    return el.checkVisibility({ opacityProperty: true }) || awaitsScroll(el);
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

  // rounded-full vira um número enorme (ex.: 1.67772e+07px).
  const radiusOf = (v) => (v.split(" ").every((x) => x.endsWith("px") && parseFloat(x) >= 999) ? "full" : v);
  const oneLine = (v) => String(v ?? "").replace(/\s+/g, " ").trim();
  // Dias de calendário e cards clicáveis não são botões para o design.
  const notAButton = (el, label) =>
    el.closest("[role=grid]") || /^\d{1,2}([:h](\d{2})?)?$/.test(label) || // dia ou horário
    el.getBoundingClientRect().height > 96 || el.querySelector("h1,h2,h3,h4,h5,h6");
  let ignoredButtons = 0;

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
    if (s.borderTopLeftRadius !== "0px") add("radius", radiusOf(s.borderTopLeftRadius));
    const shadow = s.boxShadow === "none" ? "" : cleanShadow(s.boxShadow);
    if (shadow) add("shadows", shadow);
    for (const v of [s.paddingTop, s.paddingLeft, s.rowGap, s.columnGap, s.marginBottom]) {
      if (/px$/.test(v) && parseFloat(v) > 0) add("spacing", v);
    }
    const looksButton =
      el.matches("button, [role=button], input[type=submit], input[type=button]") ||
      (el.matches("a") && !transparent(s.backgroundColor) && parseFloat(s.paddingLeft) >= 8);
    const label = looksButton ? oneLine(el.innerText || el.value || el.getAttribute("aria-label")) : "";
    if (looksButton && notAButton(el, label)) {
      ignoredButtons++;
    } else if (looksButton) {
      const background = toHex(s.backgroundColor);
      const sig = `fundo ${background ?? "transparente"}; texto ${toHex(s.color)}; raio ${radiusOf(s.borderTopLeftRadius)}; padding ${s.paddingTop} ${s.paddingLeft}; ${s.fontSize} peso ${s.fontWeight}`;
      const b = buttons.get(sig) ?? { count: 0, labels: [] };
      b.count++;
      const short = label.length > 40 ? label.slice(0, 40) + "…" : label;
      if (short && b.labels.length < 3 && !b.labels.includes(short)) b.labels.push(short);
      buttons.set(sig, b);
    }
  }

  const root = getComputedStyle(document.documentElement);
  const allVariables = [...root].filter((p) => p.startsWith("--"));
  const usedColors = new Set(["textColors", "backgrounds", "borders"].flatMap((g) => [...(counts[g]?.keys() ?? [])]));
  const variables = allVariables
    .filter((p) => !p.startsWith("--tw-")) // internas do Tailwind
    .map((p) => {
      const raw = oneLine(root.getPropertyValue(p));
      const color = CSS.supports("color", raw) && !/^(inherit|initial|unset|revert|currentcolor)$/i.test(raw);
      const value = color ? (toHex(raw) ?? "transparente") : raw;
      return { name: p, value: value.length > 80 ? value.slice(0, 80) + "…" : value, used: color && usedColors.has(value) };
    })
    .map((v) => ({ ...v, color: v.value === "transparente" || /^#[0-9A-F]{6}( \d+%)?$/.test(v.value) }));

  const top = (map, n) => [...(map ?? [])].sort((a, b) => b[1] - a[1]).slice(0, n);
  const limits = { textColors: 10, backgrounds: 10, borders: 6, typography: 12, radius: 6, shadows: 5, spacing: 12 };
  return {
    url: location.origin + location.pathname,
    elements: { total: all.length, analyzed: Math.min(all.length, MAX), visible: seen },
    groups: Object.fromEntries(Object.entries(limits).map(([k, n]) => [k, top(counts[k], n)])),
    buttons: [...buttons].sort((a, b) => b[1].count - a[1].count).slice(0, 8),
    ignoredButtons,
    pendingReveal,
    variables: variables.slice(0, 600),
    variablesTotal: allVariables.length,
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

// Junta cores que diferem em até 2 por canal (arredondamento entre lab() e rgb).
export function mergeColors(entries, tokens = new Set()) {
  const parse = (v) => v.match(/^#([0-9A-F]{2})([0-9A-F]{2})([0-9A-F]{2})(.*)$/);
  const merged = [];
  for (const [value, count] of [...entries].sort((a, b) => b[1] - a[1])) {
    const c = parse(value);
    const near = c && merged.find(([other]) => {
      const o = parse(other);
      if (tokens.has(value) && tokens.has(other)) return false; // o site as trata como cores diferentes
      return o && o[4] === c[4] && [1, 2, 3].every((i) => Math.abs(parseInt(o[i], 16) - parseInt(c[i], 16)) <= 2);
    });
    if (near) {
      near[1] += count;
      if (tokens.has(value)) near[0] = value; // prefere o valor declarado pelo site
    } else merged.push([value, count]);
  }
  return merged.sort((a, b) => b[1] - a[1]);
}

const COLOR_GROUPS = new Set(["textColors", "backgrounds", "borders"]);

// Uma linha por valor, com vagas reservadas: sem isso os apelidos de cor ocupam
// tudo e somem raio, fonte e hover.
export function selectVariables(variables) {
  const byValue = new Map();
  for (const v of [...variables].sort((a, b) => a.name.localeCompare(b.name))) {
    const kind = /hover/i.test(v.name) ? "hover" : /radius|rounded/i.test(v.name) ? "radius"
      : /font|tracking|leading/i.test(v.name) ? "font" : v.color ? "color" : "other";
    const key = `${kind}|${v.value}`;
    const line = byValue.get(key) ?? { kind, value: v.value, used: false, names: [] };
    line.names.push(v.name);
    line.used ||= v.used;
    byValue.set(key, line);
  }
  const isScale = (l) => l.names.every((n) => /weight|tracking|leading/i.test(n));
  const slots = { color: 30, hover: 8, radius: 6, font: 10, other: 6 };
  return Object.entries(slots).flatMap(([kind, max]) =>
    [...byValue.values()]
      .filter((l) => l.kind === kind && l.value !== "")
      .sort((a, b) => b.used - a.used || isScale(a) - isScale(b)) // famílias antes de pesos e escalas
      .slice(0, max));
}

export function formatDesign(d, brandSection = "") {
  const tokens = new Set(d.variables.filter((v) => v.color).map((v) => v.value));
  const out = [`# Design (rascunho de uma página)`, ``, `Fonte: ${d.url}`];
  out.push(`Elementos: ${d.elements.visible} visíveis, ${d.elements.analyzed} de ${d.elements.total} analisados.`);
  if (d.elements.analyzed < d.elements.total) out.push(`**Cortado:** a página passou do limite de elementos.`);
  if (d.pendingReveal) out.push(`Inclui ${d.pendingReveal} elementos que ainda não apareceram (animação de rolagem).`);
  out.push(`O número entre parênteses é quantas vezes o valor apareceu.`);
  if (brandSection) out.push(``, brandSection.trimEnd());
  for (const [key, title] of Object.entries(TITLES)) {
    if (!d.groups[key]?.length) continue;
    const entries = COLOR_GROUPS.has(key) ? mergeColors(d.groups[key], tokens) : d.groups[key];
    out.push(``, `## ${title}`, ...entries.map(([v, n]) => `- ${v} (${n})`));
  }
  if (d.buttons.length) {
    out.push(``, `## Botões`, `Agrupados por estilo: a contagem é do estilo; os rótulos são exemplos.`);
    out.push(...d.buttons.map(([sig, b]) => {
      const labels = b.labels.length ? b.labels.map((l) => `"${l}"`).join(", ") : "sem rótulo";
      return `- ${b.count}× ${sig}. Ex.: ${labels}`;
    }));
  }
  if (d.ignoredButtons) out.push(``, `Ignorados nos botões (calendários e cards clicáveis): ${d.ignoredButtons}.`);
  if (d.variables.length) {
    const lines = selectVariables(d.variables);
    const shown = lines.reduce((sum, l) => sum + l.names.length, 0);
    out.push(``, `## Variáveis CSS (${shown} de ${d.variablesTotal})`);
    const left = d.variablesTotal - shown;
    out.push(`Uma linha por valor. "valor em uso" diz que a cor aparece na página, não que a variável é usada.${left ? ` De fora: ${left} (internas --tw-* e além das vagas por tipo).` : ""}`);
    out.push(...lines.map((l) => {
      const names = l.names.slice(0, 4).join(", ") + (l.names.length > 4 ? ` +${l.names.length - 4}` : "");
      return `- ${names}: ${l.value}${l.used ? " (valor em uso)" : ""}`;
    }));
  }
  return out.join("\n") + "\n";
}
