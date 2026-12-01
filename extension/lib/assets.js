// Imagens da marca, lidas do que o Chrome JÁ carregou (Page.getResourceContent):
// nenhuma requisição nova ao site, e funciona mesmo quando o servidor de imagens
// só atende o domínio da loja. O app valida tudo de novo (tipo pelos bytes,
// tamanho, SVG): isto aqui só corta o que não deve nem sair da extensão.
import { scrubAsset } from "./url.js";

export const MAX_ASSET_BYTES = 150_000;
export const MAX_TOTAL_BYTES = 700_000;
const MAX_ITEMS = 8;
const MIMES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp", "image/svg+xml", "image/x-icon", "image/vnd.microsoft.icon"]);

// SVG que executa ou busca algo fora é recusado, não "limpo".
const UNSAFE_SVG = /<script|<foreignObject|<iframe|<embed|<object|<!ENTITY|\son[a-z]+\s*=|javascript:|href\s*=\s*["']\s*(?:https?:|\/\/|data:)|@import|url\(\s*["']?\s*(?:https?:|\/\/)/i;

const byteLength = (base64) => Math.floor((base64.length * 3) / 4) - (base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0);
const toBase64 = (text) => {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};

function* walk(frameTree) {
  for (const resource of frameTree.resources ?? []) yield { frameId: frameTree.frame.id, resource };
  for (const child of frameTree.childFrames ?? []) yield* walk(child);
}

/** brand: { logos: [{url, rawUrl?, ref?, svg?}], icons: [{url, rawUrl?}] }. `rawUrl` é o endereço original. */
export async function captureAssets(brand, cdp) {
  const notes = [];
  const wanted = new Map();
  for (const item of [...brand.logos, ...brand.icons]) {
    const ref = item.svg ? item.ref : item.url ? scrubAsset(item.url) : "";
    if (ref && !wanted.has(ref)) wanted.set(ref, item);
  }
  let loaded = null;
  const resources = async () => {
    loaded ??= new Map([...walk((await cdp("Page.getResourceTree")).frameTree)].map(({ frameId, resource }) => [resource.url, { frameId, resource }]));
    return loaded;
  };

  const assets = [];
  let total = 0;
  for (const [ref, item] of [...wanted].slice(0, MAX_ITEMS)) {
    let mime, data;
    if (item.svg) {
      if (UNSAFE_SVG.test(item.svg)) { notes.push("um SVG com script ou endereço externo foi deixado de fora"); continue; }
      [mime, data] = ["image/svg+xml", toBase64(item.svg)];
    } else {
      const found = (await resources()).get(item.rawUrl || item.url);
      if (!found) { notes.push("uma imagem não estava carregada na página"); continue; }
      if (!MIMES.has(found.resource.mimeType)) { notes.push("um arquivo da marca não é uma imagem aceita"); continue; }
      try {
        const content = await cdp("Page.getResourceContent", { frameId: found.frameId, url: item.rawUrl || item.url });
        [mime, data] = [found.resource.mimeType, content.base64Encoded ? content.content : toBase64(content.content)];
      } catch {
        notes.push("não foi possível ler uma imagem");
        continue;
      }
      if (mime === "image/svg+xml" && UNSAFE_SVG.test(atob(data))) { notes.push("um SVG com script ou endereço externo foi deixado de fora"); continue; }
    }
    const size = byteLength(data);
    if (size > MAX_ASSET_BYTES) { notes.push("uma imagem passou do tamanho máximo"); continue; }
    if (total + size > MAX_TOTAL_BYTES) { notes.push("uma imagem ficou de fora: limite total de imagens"); continue; }
    total += size;
    assets.push({ ref, mime, data });
  }
  if (wanted.size > MAX_ITEMS) notes.push(`${wanted.size - MAX_ITEMS} imagem(ns) além do limite de ${MAX_ITEMS}`);
  return { assets, notes };
}
