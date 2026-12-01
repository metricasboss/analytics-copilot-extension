// Hierarquia de menus. collectMenus roda DENTRO da página (autocontida).
// Inclui submenus escondidos que já estão no DOM: a estrutura é o que importa.
// Submenu que o site só cria no hover ou no clique não aparece.
export function collectMenus() {
  const MAX = 220;
  let count = 0;
  let cut = false;
  const clean = (v) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
  const textOf = (el) => {
    const copy = el.cloneNode(true);
    for (const junk of copy.querySelectorAll("style, script, svg, ul, ol, [role=menu]")) junk.remove();
    return clean(copy.textContent) || clean(el.getAttribute("aria-label") || el.querySelector("img")?.alt);
  };
  // Saudação de conta traz nome de pessoa.
  const personal = (label) => /^(olá|ola|oi|hello|hi|bem[- ]vind[oa])[,!\s]/i.test(label); // sem \b: não vale após "á"
  const pathOf = (a) => {
    try {
      const u = new URL(a.getAttribute("href"), location.href);
      if (!/^https?:$/.test(u.protocol)) return "";
      return u.origin === location.origin ? u.pathname : u.origin + u.pathname;
    } catch {
      return "";
    }
  };
  const item = (el, children) => {
    const label = textOf(el);
    if (!label || personal(label)) return children;
    if (count >= MAX) { cut = true; return []; }
    count++;
    return [{ label, path: el.matches("a[href]") ? pathOf(el) : "", children }];
  };

  const LIST = "ul, ol, [role=menu]";
  const LABEL = "a[href], button, h1, h2, h3, h4, h5, h6, summary";
  const seen = new Set();

  const walk = (node, depth) => {
    if (depth > 12 || seen.has(node)) return [];
    seen.add(node);
    if (node.matches("script, style, svg, template, form")) return [];
    if (node.matches(LABEL)) {
      // Botão que controla um painel: o painel é o submenu.
      const panel = node.getAttribute("aria-controls") && document.getElementById(node.getAttribute("aria-controls"));
      return item(node, panel ? walk(panel, depth + 1) : []);
    }
    if (node.matches("li, [role=none]")) {
      const own = [...node.querySelectorAll(LABEL)].find((el) => {
        const list = el.closest(LIST);
        return !list || !node.contains(list);
      });
      const rest = [...node.children].flatMap((child) => (child === own ? [] : walk(child, depth + 1)));
      if (!own) return rest;
      seen.add(own);
      const panel = own.getAttribute("aria-controls") && document.getElementById(own.getAttribute("aria-controls"));
      return item(own, [...(panel ? walk(panel, depth + 1) : []), ...rest]);
    }
    // Coluna com título solto seguido da lista: o título é o pai.
    const out = [];
    const children = [...node.children];
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      const next = children[i + 1];
      if (child.matches("h1,h2,h3,h4,h5,h6,p,strong") && next?.matches(LIST) && !child.querySelector("a")) {
        out.push(...item(child, walk(next, depth + 1)));
        i++;
      } else out.push(...walk(child, depth + 1));
    }
    return out;
  };

  const areas = [
    ["Menu principal", "header, [role=banner]"],
    ["Navegação", "nav, [role=navigation]"],
    ["Rodapé", "footer, [role=contentinfo]"],
  ];
  const menus = [];
  const signatures = new Set();
  const flat = (items) => items.flatMap((i) => [i.label, ...flat(i.children)]);
  for (const [name, selector] of areas) {
    for (const root of [...document.querySelectorAll(selector)].slice(0, 12)) {
      if (seen.has(root)) continue;
      const items = walk(root, 0);
      const labels = flat(items);
      if (labels.length < 3) continue;
      // Versões de celular e computador repetem o mesmo menu.
      const signature = labels.slice(0, 12).join("|").toLowerCase();
      if (signatures.has(signature)) continue;
      signatures.add(signature);
      menus.push({ name, items });
    }
  }
  return { menus, cut };
}

export function formatMenus({ menus, cut }, maxLines = 90) {
  if (!menus.length) return "## Menus\nNenhum menu reconhecido na marcação da página.\n";
  const lines = [];
  const add = (items, depth) => {
    for (const i of items) {
      lines.push(`${"  ".repeat(depth)}- ${i.label}${i.path && i.path !== "/" ? ` -> ${i.path}` : ""}`);
      add(i.children, depth + 1);
    }
  };
  for (const menu of menus) {
    lines.push(`### ${menu.name}`);
    add(menu.items, 0);
  }
  const out = ["## Menus", "Inclui submenus escondidos presentes na página. Os criados só no hover ou no clique não aparecem.", ...lines.slice(0, maxLines)];
  if (lines.length > maxLines || cut) out.push(`[CORTADO: ${Math.max(0, lines.length - maxLines)} linhas ficaram de fora${cut ? "; a coleta também parou no limite de itens" : ""}]`);
  return out.join("\n") + "\n";
}
