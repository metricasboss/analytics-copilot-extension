import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

// A política de privacidade diz que a extensão não faz chamadas de rede e não
// guarda nada no computador. Este teste mantém a promessa verdadeira: se um dia
// isso mudar, a política e os textos da loja precisam mudar junto.
const root = new URL("../extension/", import.meta.url).pathname;
const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const sources = files(root).filter((f) => /\.(js|html)$/.test(f)).map((f) => [path.relative(root, f), fs.readFileSync(f, "utf8").replace(/\/\/.*$/gm, "")]);

const FORBIDDEN = [
  [/\bfetch\s*\(/, "chamada de rede (fetch)"], [/XMLHttpRequest/, "chamada de rede (XMLHttpRequest)"], [/sendBeacon/, "envio de dados (sendBeacon)"],
  [/new\s+WebSocket/, "conexão de rede (WebSocket)"], [/chrome\.storage/, "armazenamento (chrome.storage)"], [/localStorage|sessionStorage|indexedDB/, "armazenamento no navegador"],
  [/chrome\.cookies|chrome\.history|chrome\.downloads|chrome\.identity/, "API que a política não declara"],
  [/importScripts|\beval\s*\(|new\s+Function\s*\(/, "código remoto ou dinâmico"], [/<script[^>]+src=["']https?:/, "script remoto"],
  [/https?:\/\/(?!www\.w3\.org|github\.com\/metricasboss)/, "endereço externo no código"],
];

test("política: nada de rede, armazenamento ou código remoto na extensão", () => {
  const found = [];
  for (const [file, text] of sources) for (const [pattern, why] of FORBIDDEN) if (pattern.test(text)) found.push(`${file}: ${why}`);
  assert.deepEqual(found, []);
});

test("política: o manifesto não pede acesso a sites inteiros nem injeta scripts sozinho", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
  assert.deepEqual(manifest.permissions.sort(), ["activeTab", "debugger", "nativeMessaging", "scripting"]);
  for (const key of ["host_permissions", "content_scripts", "externally_connectable", "web_accessible_resources", "optional_host_permissions"]) {
    assert.equal(key in manifest, false, key);
  }
  assert.ok(manifest.description.length <= 132);
  assert.doesNotMatch(manifest.name, /prova/i);
});
