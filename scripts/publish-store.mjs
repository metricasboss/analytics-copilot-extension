// Envia uma nova versão de uma extensão que JÁ EXISTE na Chrome Web Store (API V2) e a deixa
// em publicação em estágios: depois de aprovada, ela fica esperando; quem libera é uma pessoa.
// A API não cria itens novos: o primeiro envio é manual, no painel.
//
// Uso: node scripts/publish-store.mjs <zip> [--dry-run]
// Variáveis: CWS_PUBLISHER_ID, CWS_EXTENSION_ID, CWS_CLIENT_ID, CWS_CLIENT_SECRET, CWS_REFRESH_TOKEN
// Referência: https://developer.chrome.com/docs/webstore/api
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { compareVersions } from "./release-check.mjs";

const SECRET_NAMES = ["CWS_PUBLISHER_ID", "CWS_EXTENSION_ID", "CWS_CLIENT_ID", "CWS_CLIENT_SECRET", "CWS_REFRESH_TOKEN"];
const DEFAULT_BASE = "https://chromewebstore.googleapis.com";
const DEFAULT_TOKEN_URL = "https://oauth2.googleapis.com/token";

export class PublishError extends Error {}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function publish(options) {
  const {
    zipPath, expectedVersion, publisherId, itemId, clientId, clientSecret, refreshToken,
    baseUrl = DEFAULT_BASE, tokenUrl = DEFAULT_TOKEN_URL, dryRun = false,
    fetchImpl = fetch, log = console.log, sleep = pause, pollMs = 5000, pollLimit = 60,
  } = options;
  const secrets = [clientSecret, refreshToken].filter(Boolean);
  let accessToken = "";
  // Nada que seja segredo aparece em mensagem ou log.
  const redact = (text) => [...secrets, accessToken].filter(Boolean).reduce((t, s) => t.split(s).join("[removido]"), String(text));
  const name = `publishers/${publisherId}/items/${itemId}`;

  if (dryRun) {
    log(`[simulação] enviaria ${path.basename(zipPath)} (versão ${expectedVersion}) para ${name}`);
    log("[simulação] passos: renovar o acesso, conferir a versão atual, enviar o zip, publicar em estágios (STAGED_PUBLISH)");
    return { dryRun: true };
  }

  const call = async (step, url, init) => {
    let response;
    try {
      response = await fetchImpl(url, init);
    } catch (error) {
      throw new PublishError(`${step}: falha de rede (${redact(error.message)})`);
    }
    const text = await response.text();
    if (!response.ok) throw new PublishError(`${step}: HTTP ${response.status} ${redact(text).slice(0, 300)}`);
    try { return text ? JSON.parse(text) : {}; } catch { throw new PublishError(`${step}: resposta que não é JSON`); }
  };
  const authed = (extra = {}) => ({ ...extra, headers: { ...(extra.headers ?? {}), Authorization: `Bearer ${accessToken}` } });
  const status = () => call("consultar a loja", `${baseUrl}/v2/${name}:fetchStatus`, authed({ method: "GET" }));

  // 1) acesso
  const token = await call("renovar o acesso", tokenUrl, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: "refresh_token" }),
  });
  if (!token.access_token) throw new PublishError("renovar o acesso: a resposta não trouxe o token");
  accessToken = token.access_token;

  // 2) versão: precisa aumentar, e não pode haver revisão em andamento
  const before = await status();
  const versions = [before.publishedItemRevisionStatus, before.submittedItemRevisionStatus]
    .flatMap((revision) => revision?.distributionChannels ?? []).map((channel) => channel.crxVersion).filter(Boolean);
  const highest = versions.sort(compareVersions).at(-1);
  if (highest && compareVersions(expectedVersion, highest) <= 0) {
    throw new PublishError(`a versão ${expectedVersion} não é maior que a que já está na loja (${highest}). Aumente a versão no manifesto.`);
  }
  if (before.submittedItemRevisionStatus?.state === "PENDING_REVIEW") {
    throw new PublishError("já existe uma versão em revisão. Cancele-a no painel antes de enviar outra.");
  }
  if (before.takenDown) throw new PublishError("o item foi removido da loja (takenDown). Veja o painel.");

  // 3) envio do zip (o corpo é o arquivo, como no guia oficial)
  let uploaded = await call("enviar o zip", `${baseUrl}/upload/v2/${name}:upload`, authed({ method: "POST", body: fs.readFileSync(zipPath) }));
  for (let tries = 0; uploaded.uploadState === "IN_PROGRESS" && tries < pollLimit; tries++) {
    await sleep(pollMs);
    const now = await status();
    uploaded = { ...uploaded, uploadState: now.lastAsyncUploadState ?? "IN_PROGRESS", crxVersion: uploaded.crxVersion };
  }
  if (uploaded.uploadState !== "SUCCEEDED") {
    throw new PublishError(`enviar o zip: a loja respondeu "${uploaded.uploadState ?? "sem estado"}"`);
  }
  if (uploaded.crxVersion && uploaded.crxVersion !== expectedVersion) {
    throw new PublishError(`enviar o zip: a loja leu a versão ${uploaded.crxVersion}, e o esperado era ${expectedVersion}`);
  }
  log(`zip enviado: versão ${expectedVersion}`);

  // 4) publicação em estágios: aprovada, ela fica esperando a liberação
  const published = await call("publicar em estágios", `${baseUrl}/v2/${name}:publish`, authed({
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ publishType: "STAGED_PUBLISH" }),
  }));
  if (!["PENDING_REVIEW", "STAGED", "PUBLISHED"].includes(published.state)) {
    throw new PublishError(`publicar em estágios: estado inesperado "${published.state ?? "sem estado"}"`);
  }
  for (const warning of published.warningInfo?.warnings ?? []) log(`aviso da loja: ${warning.reason}: ${warning.description}`);
  log(`enviado para revisão: estado ${published.state}. Depois de aprovada, a versão fica em estágio até você liberar no painel.`);
  return { state: published.state, version: expectedVersion };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const zipPath = process.argv[2];
  const dryRun = process.argv.includes("--dry-run");
  if (!zipPath || zipPath.startsWith("--") || !fs.existsSync(zipPath)) {
    console.error("Uso: node scripts/publish-store.mjs <zip> [--dry-run]");
    process.exit(2);
  }
  const missing = SECRET_NAMES.filter((n) => !process.env[n]);
  if (missing.length && !dryRun) {
    console.error(`Faltam variáveis: ${missing.join(", ")}`);
    process.exit(2);
  }
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
  const { version } = JSON.parse(fs.readFileSync(path.join(root, "extension/manifest.json"), "utf8"));
  const env = process.env;
  try {
    await publish({
      zipPath, expectedVersion: version, dryRun,
      publisherId: env.CWS_PUBLISHER_ID ?? "PUBLISHER_ID", itemId: env.CWS_EXTENSION_ID ?? "EXTENSION_ID",
      clientId: env.CWS_CLIENT_ID, clientSecret: env.CWS_CLIENT_SECRET, refreshToken: env.CWS_REFRESH_TOKEN,
      baseUrl: env.CWS_API_BASE ?? DEFAULT_BASE, tokenUrl: env.CWS_TOKEN_URL ?? DEFAULT_TOKEN_URL,
    });
  } catch (error) {
    console.error(`erro: ${error.message}`);
    process.exit(1);
  }
}
