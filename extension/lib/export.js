// Exportação manual: um arquivo JSON com o que a extensão já sabe produzir
// (visão geral e, se houver, jornada), sem nada além disso. As duas entradas
// já saíram dos coletores com endereços mascarados e sem copy, menus ou rótulos.

const day = (now) => new Date(now).toISOString().slice(0, 10);
const safe = (value) => String(value).replace(/[^a-z0-9.-]/gi, "-").replace(/\.{2,}/g, ".").replace(/^[.-]+|[.-]+$/g, "").slice(0, 60) || "pagina";

function parse(text, label) {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${label}: o texto não é um JSON válido.`);
  }
}

export function exportJson(overviewText, journeyText, now = Date.now()) {
  const overview = parse(overviewText, "visão geral");
  const journey = journeyText ? parse(journeyText, "jornada") : null;
  if (!overview?.source?.host) throw new Error("A visão geral veio sem origem.");
  const data = {
    format: "analytics-copilot-export",
    protocol: 1,
    exportedAt: new Date(now).toISOString(),
    overview,
    ...(journey ? { journey } : {}),
  };
  return {
    text: JSON.stringify(data, null, 2),
    filename: `analytics-copilot-${safe(overview.source.host)}-${day(now)}.json`,
  };
}
