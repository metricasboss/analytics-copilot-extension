import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkExtension, validVersion } from "../scripts/package-extension.mjs";

test("pacote: a extensão do repositório passa na conferência", () => {
  const result = checkExtension(fileURLToPath(new URL("../extension", import.meta.url)));
  assert.deepEqual(result.errors, []);
});

test("pacote: versão do manifest segue a regra da loja", () => {
  for (const v of ["1", "0.2.0", "2.10.2", "3.1.2.4567"]) assert.ok(validVersion(v), v);
  for (const v of ["0.0.0", "01.2", "1.2.3.4.5", "1.65536", "1.0-beta", ""]) assert.ok(!validVersion(v), v);
});

test("pacote: reprova arquivo faltando, intruso, código remoto e texto executado", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "acp-"));
  const write = (file, text) => fs.writeFileSync(path.join(dir, file), text);
  write("manifest.json", JSON.stringify({ manifest_version: 3, name: "X (prova)", version: "1.0", background: { service_worker: "bg.js" }, icons: { 16: "falta.png" } }));
  write("bg.js", 'import { a } from "./nao-existe.js";\neval("1");\n');
  write("popup.html", '<script src="https://cdn.example.com/a.js"></script>');
  write(".env", "SEGREDO=1");
  const { errors, warnings } = checkExtension(dir);
  for (const expected of [/falta\.png/, /fora do pacote: \.\/nao-existe/, /executa texto/, /código remoto/, /\.env/]) {
    assert.ok(errors.some((e) => expected.test(e)), `${expected}: ${errors.join(" | ")}`);
  }
  assert.match(warnings.join(), /prova/);
});
