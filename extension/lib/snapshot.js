// Resume a árvore de acessibilidade (CDP Accessibility.getFullAXTree) em texto.
const CONTROLS = new Set(
  ("button link textbox searchbox combobox listbox option checkbox radio switch slider spinbutton tab " +
    "menuitem menuitemcheckbox menuitemradio treeitem").split(" "),
);
const SECTIONS = new Set("banner navigation main contentinfo complementary form search dialog region".split(" "));

const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const clip = (s, n = 160) => (s.length > n ? s.slice(0, n) + "…" : s);

export function summarizeAxTree(nodes, { maxChars = 24000 } = {}) {
  const byId = new Map(nodes.map((n) => [n.nodeId, n]));
  const lines = [];
  let last = "";

  const push = (depth, line) => {
    if (line !== last) lines.push("  ".repeat(Math.min(depth, 6)) + line);
    last = line;
  };

  // Pilha explícita: páginas profundas estouram recursão.
  const stack = nodes.filter((n) => !n.parentId).map((n) => [n, 0, ""]).reverse();
  while (stack.length) {
    const [node, depth, covered] = stack.pop();
    const role = node.role?.value ?? "";
    const name = clean(node.name?.value);
    let childDepth = depth;
    let childCovered = covered;

    if (!node.ignored) {
      if (CONTROLS.has(role)) {
        // node.value (o que a pessoa digitou) fica de fora de propósito.
        const flags = (node.properties ?? [])
          .filter((p) => ["checked", "expanded", "disabled", "selected"].includes(p.name))
          .filter((p) => p.value?.value !== false && p.value?.value !== "false")
          .map((p) => p.name);
        const id = node.backendDOMNodeId ?? "-";
        push(depth, `[${id}] ${role} "${clip(name)}"${flags.length ? ` (${flags.join(", ")})` : ""}`);
        // O que a pessoa digitou aparece como filho do campo: não descer.
        if (["textbox", "searchbox", "spinbutton"].includes(role)) continue;
        childCovered = name;
        childDepth++;
      } else if (role === "heading" && name) {
        push(depth, `# ${clip(name)}`);
        childCovered = name;
      } else if (role === "image" && name && !covered.includes(name)) {
        push(depth, `img "${clip(name)}"`);
      } else if (SECTIONS.has(role)) {
        push(depth, `<${role}${name ? ` "${clip(name, 60)}"` : ""}>`);
        childDepth++;
      } else if (role === "StaticText") {
        if (name && !covered.includes(name)) push(depth, clip(name, 300));
        continue; // filhos são só InlineTextBox
      }
    }

    const children = node.childIds ?? [];
    for (let i = children.length - 1; i >= 0; i--) {
      const child = byId.get(children[i]);
      if (child) stack.push([child, childDepth, childCovered]);
    }
  }

  let out = "";
  let used = 0;
  for (const line of lines) {
    if (out.length + line.length + 1 > maxChars) break;
    out += line + "\n";
    used++;
  }
  if (used < lines.length) out += `[CORTADO: ${lines.length - used} de ${lines.length} linhas ficaram de fora]\n`;
  return out;
}
