// Imagens da página. collectImages roda DENTRO da página (autocontida).
// Nada é baixado: só endereço, tamanho e texto alternativo.
export function collectImages() {
  const oneLine = (v) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  const address = (value) => {
    try {
      let u = new URL(value, location.href);
      // Otimizadores (ex.: /_next/image?url=…) guardam o arquivo real na query.
      const inner = /\/_next\/image|\/_vercel\/image/.test(u.pathname) && u.searchParams.get("url");
      if (inner) u = new URL(inner, u);
      return /^https?:$/.test(u.protocol) ? u.origin + u.pathname : "";
    } catch {
      return "";
    }
  };
  const found = new Map();
  const skipped = { pixels: 0, inline: 0 };
  const add = (url, info) => {
    if (!url) { skipped.inline++; return; } // data: e blob:
    const known = found.get(url);
    if (known) known.count++;
    else found.set(url, { url, count: 1, ...info });
  };

  for (const img of [...document.images].slice(0, 800)) {
    const r = img.getBoundingClientRect();
    if ((img.naturalWidth && img.naturalWidth <= 2) || (r.width <= 2 && r.height <= 2 && img.complete)) {
      skipped.pixels++;
      continue;
    }
    add(address(img.currentSrc || img.src), {
      source: "img",
      width: Math.round(r.width), height: Math.round(r.height),
      natural: img.naturalWidth ? [img.naturalWidth, img.naturalHeight] : null,
      alt: img.hasAttribute("alt") ? oneLine(img.alt) : null,
      lazy: img.loading === "lazy",
      firstFold: r.width > 0 && r.top + scrollY < innerHeight,
      inLink: Boolean(img.closest("a")),
    });
  }
  for (const el of [...document.querySelectorAll("body *")].slice(0, 5000)) {
    const background = getComputedStyle(el).backgroundImage;
    if (!background.includes("url(")) continue;
    const r = el.getBoundingClientRect();
    for (const [, value] of background.matchAll(/url\("([^"]+)"\)/g)) {
      add(address(value), {
        source: "fundo CSS",
        width: Math.round(r.width), height: Math.round(r.height),
        natural: null, alt: null, lazy: false,
        firstFold: r.width > 0 && r.top + scrollY < innerHeight, inLink: false,
      });
    }
  }
  const list = [...found.values()].sort((a, b) => b.firstFold - a.firstFold || b.width * b.height - a.width * a.height);
  return { total: list.length, list: list.slice(0, 200), skipped, density: devicePixelRatio || 1 };
}

// Maior que o dobro do necessário para a tela: candidata a otimização.
export const isOversized = (image, density) =>
  Boolean(!/\.svg$/i.test(image.url) && image.natural && image.width > 0 && image.natural[0] > image.width * density * 2 && image.natural[0] > 200);

export function formatImages({ total, list, skipped, density }, max = 25) {
  if (!total) return "## Imagens\nNenhuma imagem com endereço http(s).\n";
  const noAlt = list.filter((i) => i.source === "img" && i.alt === null).length;
  const big = list.filter((i) => isOversized(i, density)).length;
  const out = [
    `## Imagens (${Math.min(max, total)} de ${total})`,
    `Sem atributo alt: ${noAlt}. Maiores que o necessário: ${big}. Fora da lista: ${skipped.inline} embutidas (data:/blob:) e ${skipped.pixels} pixels de rastreio. Primeira dobra e maiores primeiro.`,
  ];
  for (const i of list.slice(0, max)) {
    const notes = [
      i.source === "img" ? "" : i.source,
      `${i.width}×${i.height} na tela`,
      i.natural ? `arquivo ${i.natural[0]}×${i.natural[1]}` : "",
      i.firstFold ? "1ª dobra" : "",
      i.firstFold && i.lazy ? "lazy na 1ª dobra" : "",
      isOversized(i, density) ? "maior que o necessário" : "",
      i.source !== "img" ? "" : i.alt === null ? "sem alt" : i.alt ? `alt "${i.alt}"` : "alt vazio",
      i.count > 1 ? `${i.count}×` : "",
    ].filter(Boolean);
    out.push(`- ${i.url} (${notes.join("; ")})`);
  }
  return out.join("\n") + "\n";
}
