// Captura estruturada para o app. Só campos escolhidos entram: sem copy, menus,
// rótulos de botão nem alt. Nada de chaves terminadas em "name" ou "address": o
// filtro de dados pessoais do app as mascararia (use "label" e "url").
// Tudo aqui vem de uma página web: é dado não confiável, e o app revalida.
import { analyzeRecording } from "./journey.js";

export const PROTOCOL = 1;
export const MAX_CAPTURE_BYTES = 200_000;
export const MAX_ASSETS_BYTES = 1_300_000;

const take = (list, max, notes, label) => {
  if (list.length > max) notes.push(`${label}: ${list.length - max} item(ns) fora do limite`);
  return list.slice(0, max);
};

const host = (url) => {
  try { return new URL(url).hostname; } catch { return ""; }
};

const envelope = (kind, url, body, notes, now) => {
  const capture = { protocol: PROTOCOL, kind, capturedAt: new Date(now).toISOString(), source: { url, host: host(url) }, ...body, notes };
  const text = JSON.stringify(capture);
  if (new TextEncoder().encode(text).length > MAX_CAPTURE_BYTES) throw new Error("A captura passou do tamanho máximo.");
  return text;
};

// "Visão geral": marca e stack.
export function overviewCapture({ url, brand, stack }, now = Date.now()) {
  const notes = [];
  return envelope("overview", url, {
    brand: {
      label: { value: brand.name.value, confidence: brand.name.confidence, evidence: brand.name.evidence },
      colors: brand.colors.map(({ color, confidence, neutral, evidence }) => ({ color, confidence, neutral, evidence })),
      // `ref` liga o logo à imagem guardada pelo app (capture_assets).
      logos: brand.logos.map(({ kind, url: logoUrl, size, ref }) => ({ kind, url: logoUrl ?? "", size: size ?? "", ref: logoUrl || ref || "" })),
      icons: brand.icons.map(({ url: iconUrl }) => ({ url: iconUrl })),
      fonts: Object.entries(brand.roles).map(([role, family]) => ({ role, family })),
    },
    stack: take(stack.found, 40, notes, "stack").map((f) => ({
      category: f.category, label: f.name, confidence: f.confidence, ids: f.ids, evidence: f.evidence,
    })),
  }, notes, now);
}

// "Imagens da marca": os bytes que o Chrome já tinha carregado. O app valida de novo.
export function assetsCapture({ url, assets, notes }, now = Date.now()) {
  const capture = {
    protocol: PROTOCOL, kind: "assets", capturedAt: new Date(now).toISOString(), source: { url, host: host(url) },
    assets: assets.map(({ ref, mime, data }) => ({ ref, mime, data })), notes,
  };
  const text = JSON.stringify(capture);
  if (new TextEncoder().encode(text).length > MAX_ASSETS_BYTES) throw new Error("As imagens passaram do tamanho máximo.");
  return text;
}

// "Jornada": páginas mascaradas, eventos só com nomes e tipos, e o plano.
export function journeyCapture(recording, now = Date.now()) {
  if (!recording) throw new Error("Nenhuma jornada gravada. Grave uma na extensão antes.");
  const notes = [];
  if (!recording.stoppedAt) notes.push("gravação ainda em andamento");
  if (recording.dropped) notes.push(`${recording.dropped} evento(s) descartado(s) no limite da gravação`);
  const { rows, others } = analyzeRecording(recording);
  return envelope("journey", recording.pages[0]?.url ?? "", {
    startedAt: new Date(recording.startedAt).toISOString(),
    pages: take(recording.pages, 100, notes, "páginas").map((p, index) => ({ index, url: p.url, openedMs: p.at - recording.startedAt })),
    events: take(recording.events, 600, notes, "eventos").map((e) => ({
      event: e.name, source: e.source, measurementId: e.tid ?? "", page: e.page,
      ms: e.at - recording.startedAt, via: e.via ?? "",
      fields: Object.entries(e.params).map(([key, type]) => ({ key, type })),
      items: e.items, itemFields: e.itemFields, currency: e.currency,
    })),
    plan: rows.map(({ name, ...rest }) => ({ event: name, ...rest })),
    otherEvents: take(others, 60, notes, "outros eventos").map(([event, counts]) => ({ event, ...counts })),
  }, notes, now);
}
