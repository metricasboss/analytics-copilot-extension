import test from "node:test";
import assert from "node:assert/strict";
import { exportJson } from "../extension/lib/export.js";

const overview = JSON.stringify({ protocol: 1, kind: "overview", source: { url: "https://www.loja.test/", host: "www.loja.test" }, brand: { label: { value: "Loja" } } });
const journey = JSON.stringify({ protocol: 1, kind: "journey", source: { url: "https://www.loja.test/", host: "www.loja.test" }, pages: [] });
const NOW = Date.parse("2026-12-02T10:00:00Z");

test("exportação: um arquivo com a visão geral, a jornada quando houver e a data", () => {
  const both = exportJson(overview, journey, NOW);
  const data = JSON.parse(both.text);
  assert.deepEqual(Object.keys(data), ["format", "protocol", "exportedAt", "overview", "journey"]);
  assert.equal(data.format, "analytics-copilot-export");
  assert.equal(data.exportedAt, "2026-12-02T10:00:00.000Z");
  assert.equal(both.filename, "analytics-copilot-www.loja.test-2026-12-02.json");
  assert.equal("journey" in JSON.parse(exportJson(overview, null, NOW).text), false);
});

test("exportação: nome de arquivo seguro mesmo com host estranho, e JSON inválido é recusado", () => {
  const odd = JSON.stringify({ kind: "overview", source: { host: "../../etc/passwd\u0000 x" } });
  const { filename } = exportJson(odd, null, NOW);
  assert.match(filename, /^analytics-copilot-[a-z0-9.-]+-2026-12-02\.json$/i);
  assert.ok(!filename.includes("/") && !filename.includes(".."), filename);
  assert.throws(() => exportJson("não é json", null, NOW), /JSON/);
  assert.throws(() => exportJson(JSON.stringify({ kind: "overview" }), null, NOW), /origem/);
});
