// Copy e CTAs por seção. collectCopy roda DENTRO da página (autocontida).
export function collectCopy() {
  // E-mail, CPF e telefone que apareçam em texto são mascarados na origem.
  const mask = (v) =>
    v
      .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[e-mail]")
      .replace(/\b\d{3}\.?\d{3}\.?\d{3}-\d{2}\b/g, "[cpf]")
      .replace(/(\+55\s?)?\(?\b\d{2}\)?\s?9?\d{4}-\d{4}\b/g, "[telefone]");
  const clean = (v, n = 160) => {
    const s = mask(String(v ?? "").replace(/\s+/g, " ").trim());
    return s.length > n ? s.slice(0, n) + "…" : s;
  };
  const greeting = (v) => /^(olá|ola|oi|hello|hi|bem[- ]vind[oa])[,!\s]/i.test(v);
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && el.checkVisibility({ visibilityProperty: true });
  };
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const filled = (color) => {
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    if (a < 200) return "";
    return Math.max(r, g, b) - Math.min(r, g, b) > 40 ? "colorido" : "neutro";
  };
  const ACTION = /^(compr|adicion|assin|agend|fal[ae]|conhe|baix|cadastr|inscrev|garant|quero|comece|come[cç]ar|experiment|test[ae]|solicit|pe[cç]a|ver |veja|confira|aproveit|saiba|descubra|fa[cç]a|entre|crie|reserv|calcul|simul|finaliz|continu|buy|add|shop|get|start|try|sign|book|download|learn)/i;
  const styleOf = (el) => {
    const s = getComputedStyle(el);
    const background = filled(s.backgroundColor);
    const r = el.getBoundingClientRect();
    if (r.height > 96) return "";
    const padded = parseFloat(s.paddingLeft) >= 10;
    if (background === "colorido" && padded) return "principal";
    if (background === "neutro" && padded && parseFloat(s.borderTopLeftRadius) > 0) return "preenchido neutro";
    if (padded && parseFloat(s.borderTopWidth) > 0 && s.borderTopStyle !== "none") return "contorno";
    return "";
  };
  const destination = (el) => {
    const href = el.closest("a")?.getAttribute("href");
    if (!href) return "";
    if (/^#[A-Za-z][\w-]{0,30}$/.test(href)) return href;
    try {
      const u = new URL(href, location.href);
      if (!/^https?:$/.test(u.protocol)) return "";
      return u.origin === location.origin ? u.pathname : u.origin + u.pathname;
    } catch {
      return "";
    }
  };

  const sections = [{ level: 0, title: "(antes do primeiro título)", texts: [], ctas: [] }];
  const triggers = new Map();
  const TRIGGERS = [
    ["Frete", /frete gr[aá]tis|entrega gr[aá]tis/i],
    ["Desconto", /\b\d{1,2}\s?% (off|de desconto)|cupom|a partir de R\$/i],
    ["Parcelamento", /\d{1,2}\s?x (de|sem juros)|sem juros/i],
    ["Urgência", /[uú]ltim[ao]s? (unidades|vagas|dias|horas)|s[oó] hoje|por tempo limitado|termina em|corra/i],
    ["Garantia e troca", /garantia|devolu[cç][aã]o|troca gr[aá]tis|reembolso/i],
    ["Prova social", /\+?\s?\d[\d.]* (clientes|empresas|marcas|avalia[cç][oõ]es|alunos)|confiam|mais vendidos?/i],
  ];
  const ctas = new Map();
  const chrome = "header, nav, footer, [role=banner], [role=navigation], [role=contentinfo], [role=grid]";
  const nodes = [...document.querySelectorAll("h1,h2,h3,h4,p,li,span,strong,small,a,button,[role=button],input[type=submit]")].slice(0, 6000);

  for (const el of nodes) {
    const isAction = el.matches("a, button, [role=button], input[type=submit]");
    if (!visible(el)) continue;
    const raw = isAction ? el.innerText || el.value || el.getAttribute("aria-label") : el.innerText;
    const text = clean(raw);
    if (!text || greeting(text)) continue;

    if (text.length <= 160) {
      for (const [name, pattern] of TRIGGERS) {
        if (!pattern.test(text)) continue;
        const list = triggers.get(name) ?? new Set();
        if (list.size < 3 && ![...list].some((t) => t.includes(text) || text.includes(t))) list.add(text);
        triggers.set(name, list);
      }
    }
    const outside = !el.closest(chrome);
    if (/^H[1-4]$/.test(el.tagName) && outside) {
      sections.push({ level: Number(el.tagName[1]), title: clean(raw, 120), texts: [], ctas: [] });
      continue;
    }
    const section = sections[sections.length - 1];
    if (el.tagName === "P" && outside && text.length >= 30 && !el.closest("a, button") && section.texts.length < 2) {
      section.texts.push(text);
    }
    if (!isAction || text.length > 60 || /^\d/.test(text)) continue;
    const kind = styleOf(el) || (ACTION.test(text) ? "texto" : "");
    // No cabeçalho e rodapé, só botão com cara de botão conta como CTA.
    if (!kind || (!outside && !["principal", "preenchido neutro", "contorno"].includes(kind))) continue;
    if (kind !== "principal" && !ACTION.test(text)) continue;
    const r = el.getBoundingClientRect();
    const key = text.toLowerCase();
    const cta = ctas.get(key) ?? { text, kind, count: 0, firstFold: false, destination: destination(el), where: outside ? section.title : "cabeçalho, menu ou rodapé" };
    cta.count++;
    cta.firstFold ||= r.top + scrollY < innerHeight;
    ctas.set(key, cta);
    if (outside && !section.ctas.includes(text) && section.ctas.length < 4) section.ctas.push(text);
  }

  const rank = { principal: 0, "preenchido neutro": 1, contorno: 2, texto: 3 };
  const used = sections.filter((s) => s.level || s.texts.length || s.ctas.length);
  return {
    title: clean(document.title),
    description: clean(document.querySelector('meta[name="description"]')?.content, 220),
    h1: [...document.querySelectorAll("h1")].map((h) => clean(h.innerText, 160)).filter(Boolean).slice(0, 5),
    sections: used.slice(0, 60),
    sectionsTotal: used.length,
    ctas: [...ctas.values()].sort((a, b) => b.firstFold - a.firstFold || rank[a.kind] - rank[b.kind] || b.count - a.count).slice(0, 40),
    ctasTotal: ctas.size,
    triggers: [...triggers].map(([name, list]) => [name, [...list]]),
  };
}

export function formatCopy(c, { maxCtas = 15, maxSections = 18 } = {}) {
  const out = ["## CTAs", `Classificados pelo estilo e pelo verbo; confira. ${Math.min(maxCtas, c.ctasTotal)} de ${c.ctasTotal}. Primeira dobra primeiro.`];
  for (const a of c.ctas.slice(0, maxCtas)) {
    const notes = [a.kind, a.firstFold ? "1ª dobra" : "", a.count > 1 ? `${a.count}×` : "", a.destination ? `-> ${a.destination}` : "", `em "${a.where}"`];
    out.push(`- "${a.text}" (${notes.filter(Boolean).join("; ")})`);
  }
  if (!c.ctas.length) out.push("- Nenhum identificado.");
  out.push("", "## Copy", `- Título da aba: ${c.title}`);
  out.push(`- Meta description: ${c.description || "ausente"}`);
  out.push(`- H1 (${c.h1.length}): ${c.h1.map((h) => `"${h}"`).join(", ") || "ausente"}`);
  if (c.triggers.length) {
    out.push("", "### Argumentos encontrados no texto");
    out.push(...c.triggers.map(([name, list]) => `- ${name}: ${list.map((t) => `"${t}"`).join("; ")}`));
  }
  out.push("", `### Por seção (${Math.min(maxSections, c.sectionsTotal)} de ${c.sectionsTotal})`);
  for (const s of c.sections.slice(0, maxSections)) {
    out.push(`- ${s.level ? `H${s.level} ` : ""}${s.title}`);
    out.push(...s.texts.map((t) => `  - texto: ${t}`));
    if (s.ctas.length) out.push(`  - ações: ${s.ctas.map((t) => `"${t}"`).join(", ")}`);
  }
  return out.join("\n") + "\n";
}
