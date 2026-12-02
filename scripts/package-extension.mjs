// Confere a pasta extension/ e monta o zip. Não envia nada à loja.
// Uso: node scripts/package-extension.mjs [--check]
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const ALLOWED = new Set([".js", ".json", ".html", ".png"]);

export function listFiles(dir, base = dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? listFiles(full, base) : [path.relative(base, full).split(path.sep).join("/")];
  }).sort();
}

// Versão do manifest: 1 a 4 inteiros de 0 a 65535, sem zero à esquerda, não toda zero.
export function validVersion(version) {
  const parts = String(version).split(".");
  return parts.length >= 1 && parts.length <= 4 &&
    parts.every((p) => /^(0|[1-9]\d*)$/.test(p) && Number(p) <= 65535) && parts.some((p) => p !== "0");
}

export function checkExtension(dir) {
  const errors = [];
  const warnings = [];
  const files = listFiles(dir);
  const has = (file) => files.includes(file);
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"));
  } catch (e) {
    return { errors: [`manifest.json ilegível: ${e.message}`], warnings, files, manifest: null };
  }
  if (manifest.manifest_version !== 3) errors.push("manifest_version precisa ser 3");
  if (!validVersion(manifest.version)) errors.push(`versão inválida: ${manifest.version}`);
  if ((manifest.description ?? "").length > 132) errors.push("descrição passa de 132 caracteres");

  const referenced = [
    manifest.background?.service_worker, manifest.action?.default_popup,
    ...Object.values(manifest.icons ?? {}), ...Object.values(manifest.action?.default_icon ?? {}),
  ].filter(Boolean);
  for (const file of referenced) if (!has(file)) errors.push(`o manifest cita um arquivo que não existe: ${file}`);

  for (const file of files) {
    if (!ALLOWED.has(path.extname(file))) errors.push(`arquivo que não deveria ir no pacote: ${file}`);
    if (!/\.(js|html)$/.test(file)) continue;
    const source = fs.readFileSync(path.join(dir, file), "utf8");
    // A loja proíbe código vindo de fora do pacote.
    if (/\beval\s*\(|new\s+Function\s*\(/.test(source)) errors.push(`${file}: executa texto como código`);
    if (/<script[^>]+src=["']https?:|\bimport\s*\(\s*["']https?:|from\s+["']https?:/.test(source)) {
      errors.push(`${file}: carrega código remoto`);
    }
    const imports = file.endsWith(".js")
      ? [...source.matchAll(/^\s*import\s[^"']*["'](\.[^"']+)["']/gm)].map((m) => m[1])
      : [...source.matchAll(/<script[^>]+src=["']([^"':]+)["']/g)].map((m) => `./${m[1]}`);
    for (const target of imports) {
      const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(file), target));
      if (!has(resolved)) errors.push(`${file}: importa um arquivo fora do pacote: ${target}`);
    }
  }
  if (/\(prova\)/i.test(manifest.name ?? "")) warnings.push('o nome ainda diz "(prova)": trocar antes de publicar');
  return { errors, warnings, files, manifest };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
  const dir = path.join(root, "extension");
  const { errors, warnings, files, manifest } = checkExtension(dir);
  for (const w of warnings) console.log(`aviso: ${w}`);
  if (errors.length) {
    for (const e of errors) console.error(`erro: ${e}`);
    process.exit(1);
  }
  console.log(`extensão ${manifest.version}: ${files.length} arquivos conferidos`);
  if (!process.argv.includes("--check")) {
    const dist = path.join(root, "dist");
    fs.mkdirSync(dist, { recursive: true });
    const zip = path.join(dist, `analytics-copilot-bridge-${manifest.version}.zip`);
    fs.rmSync(zip, { force: true }); // zip acrescenta a um arquivo existente
    execFileSync("zip", ["-qX", zip, ...files], { cwd: dir });
    console.log(`pacote: ${path.relative(root, zip)}`);
  }
}
