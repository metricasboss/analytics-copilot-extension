// Confere se a versão do manifesto pode ser lançada: precisa ser MAIOR que a do último
// lançamento (tag vX.Y.Z) e ainda não ter sido lançada. A loja também recusa versão que
// não aumenta, mas aqui o erro vem antes de qualquer envio.
// Uso: node scripts/release-check.mjs   (precisa do histórico de tags: fetch-depth 0)
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { validVersion } from "./package-extension.mjs";

const parts = (version) => String(version).split(".").map(Number);

/** -1, 0 ou 1. "1.2" vale como "1.2.0.0", como na regra do manifesto. */
export function compareVersions(a, b) {
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const [p, q] = [x[i] ?? 0, y[i] ?? 0];
    if (p !== q) return p < q ? -1 : 1;
  }
  return 0;
}

/** Devolve a lista de problemas; vazia quando pode lançar. */
export function checkRelease(version, tags) {
  if (!validVersion(version)) return [`A versão do manifesto não é válida: ${version}`];
  const released = tags.map((t) => /^v(\d+(?:\.\d+){0,3})$/.exec(t)?.[1]).filter((v) => v && validVersion(v));
  const problems = [];
  if (released.some((v) => compareVersions(v, version) === 0)) problems.push(`A versão ${version} já foi lançada (tag v${version}).`);
  const latest = released.sort(compareVersions).at(-1);
  if (latest && compareVersions(version, latest) < 0) problems.push(`A versão ${version} é menor que a última lançada, ${latest}. A loja só aceita versões que aumentam.`);
  return problems;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
  const { version } = JSON.parse(fs.readFileSync(path.join(root, "extension/manifest.json"), "utf8"));
  const tags = execFileSync("git", ["tag", "--list", "v*"], { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);
  const problems = checkRelease(version, tags);
  if (problems.length) {
    for (const problem of problems) console.error(`erro: ${problem}`);
    process.exit(1);
  }
  console.log(`versão ${version} pode ser lançada (tags existentes: ${tags.length})`);
}
