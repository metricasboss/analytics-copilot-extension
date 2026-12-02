import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { compareVersions, checkRelease } from "../scripts/release-check.mjs";
import { publish, PublishError } from "../scripts/publish-store.mjs";

test("versões: comparação como no manifesto (partes ausentes valem zero)", () => {
  assert.equal(compareVersions("1.0.0", "1.0"), 0);
  assert.equal(compareVersions("1.2.10", "1.2.9"), 1);
  assert.equal(compareVersions("0.9.9", "1.0.0"), -1);
  assert.equal(compareVersions("1.0.0.1", "1.0.0"), 1);
});

test("lançamento: recusa versão repetida, menor ou inválida; ignora tags que não são versão", () => {
  assert.deepEqual(checkRelease("1.0.0", []), []);
  assert.deepEqual(checkRelease("1.1.0", ["v1.0.0", "v1.0.1", "nao-e-versao", "v2-beta"]), []);
  assert.match(checkRelease("1.0.0", ["v1.0.0"]).join(), /já foi lançada/);
  assert.match(checkRelease("1.0.0", ["v1.2.0"]).join(), /menor que a última/);
  assert.match(checkRelease("1.0-beta", []).join(), /não é válida/);
  assert.match(checkRelease("0.0.0", []).join(), /não é válida/);
});

// A loja de mentira: registra cada chamada e responde como a API V2 documentada.
async function fakeStore(handlers = {}) {
  const calls = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const body = Buffer.concat(chunks);
      const key = `${req.method} ${req.url}`;
      calls.push({ key, headers: req.headers, body });
      const reply = (handlers[key] ?? handlers.default)?.({ calls, body, req }) ?? [404, {}];
      res.writeHead(reply[0], { "content-type": "application/json" });
      res.end(typeof reply[1] === "string" ? reply[1] : JSON.stringify(reply[1]));
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { base, calls, close: () => server.close() };
}

const NAME = "publishers/PUB1/items/ITEM1";
const STATUS = `GET /v2/${NAME}:fetchStatus`, UPLOAD = `POST /upload/v2/${NAME}:upload`, PUBLISH = `POST /v2/${NAME}:publish`;
const secretsInOutput = ["SEGREDO-CLIENTE", "REFRESH-SECRETO", "TOKEN-DE-ACESSO"];
const zip = () => { const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cws-")), "ext.zip"); fs.writeFileSync(f, Buffer.from("PK-zip-falso")); return f; };
const options = (store, extra = {}) => ({
  zipPath: zip(), expectedVersion: "1.1.0", publisherId: "PUB1", itemId: "ITEM1", clientId: "CLIENTE", clientSecret: "SEGREDO-CLIENTE",
  refreshToken: "REFRESH-SECRETO", baseUrl: store.base, tokenUrl: `${store.base}/token`, sleep: async () => {}, ...extra,
});
const ok = {
  "POST /token": () => [200, { access_token: "TOKEN-DE-ACESSO", expires_in: 3600 }],
  [STATUS]: () => [200, { publishedItemRevisionStatus: { state: "PUBLISHED", distributionChannels: [{ crxVersion: "1.0.0", deployPercentage: 100 }] } }],
  [UPLOAD]: () => [200, { uploadState: "SUCCEEDED", crxVersion: "1.1.0" }],
  [PUBLISH]: () => [200, { state: "PENDING_REVIEW" }],
};

test("loja: renova o acesso, confere a versão, envia o zip e publica em estágios, na ordem certa", async () => {
  const store = await fakeStore(ok);
  const lines = [];
  try {
    const result = await publish(options(store, { log: (l) => lines.push(l) }));
    assert.deepEqual(result, { state: "PENDING_REVIEW", version: "1.1.0" });
    assert.deepEqual(store.calls.map((c) => c.key), ["POST /token", STATUS, UPLOAD, PUBLISH]);
    const [token, , upload, pub] = store.calls;
    assert.match(token.body.toString(), /grant_type=refresh_token/);
    assert.match(token.body.toString(), /refresh_token=REFRESH-SECRETO/);
    assert.equal(upload.headers.authorization, "Bearer TOKEN-DE-ACESSO");
    assert.equal(upload.body.toString(), "PK-zip-falso", "o corpo do envio é o próprio zip");
    assert.deepEqual(JSON.parse(pub.body), { publishType: "STAGED_PUBLISH" });
    assert.ok(secretsInOutput.every((s) => !lines.join("\n").includes(s)), "nenhum segredo no log");
  } finally { store.close(); }
});

test("loja: envio em andamento é acompanhado até terminar", async () => {
  let polls = 0;
  const store = await fakeStore({
    ...ok,
    [UPLOAD]: () => [200, { uploadState: "IN_PROGRESS" }],
    [STATUS]: ({ calls }) => (calls.filter((c) => c.key === STATUS).length === 1
      ? [200, { publishedItemRevisionStatus: { distributionChannels: [{ crxVersion: "1.0.0" }] } }]
      : [200, { lastAsyncUploadState: ++polls < 3 ? "IN_PROGRESS" : "SUCCEEDED" }]),
  });
  try {
    await publish(options(store));
    assert.equal(polls, 3);
    assert.equal(store.calls.at(-1).key, PUBLISH);
  } finally { store.close(); }
});

test("loja: versão que não aumenta, revisão pendente e item removido são recusados antes do envio", async () => {
  const cases = [
    [{ publishedItemRevisionStatus: { distributionChannels: [{ crxVersion: "1.1.0" }] } }, /não é maior/],
    [{ submittedItemRevisionStatus: { state: "PENDING_REVIEW", distributionChannels: [{ crxVersion: "1.2.0" }] } }, /não é maior/],
    [{ submittedItemRevisionStatus: { state: "PENDING_REVIEW", distributionChannels: [] } }, /em revisão/],
    [{ takenDown: true }, /removido/],
  ];
  for (const [status, expected] of cases) {
    const store = await fakeStore({ ...ok, [STATUS]: () => [200, status] });
    try {
      await assert.rejects(publish(options(store)), (e) => e instanceof PublishError && expected.test(e.message));
      assert.ok(!store.calls.some((c) => c.key === UPLOAD), "não chegou a enviar");
    } finally { store.close(); }
  }
});

test("loja: envio que falha, versão lida diferente ou estado estranho não publicam", async () => {
  const cases = [
    [{ [UPLOAD]: () => [200, { uploadState: "FAILED" }] }, /FAILED/],
    [{ [UPLOAD]: () => [200, { uploadState: "SUCCEEDED", crxVersion: "9.9.9" }] }, /leu a versão 9\.9\.9/],
    [{ [UPLOAD]: () => [200, {}] }, /sem estado/],
    [{ [PUBLISH]: () => [200, { state: "REJECTED" }] }, /estado inesperado/],
  ];
  for (const [change, expected] of cases) {
    const store = await fakeStore({ ...ok, ...change });
    try {
      await assert.rejects(publish(options(store)), (e) => expected.test(e.message));
      if (!("POST /v2/" + NAME + ":publish" in change)) assert.ok(!store.calls.some((c) => c.key === PUBLISH), "não publicou");
    } finally { store.close(); }
  }
});

test("loja: erro HTTP e falha de acesso mostram o motivo sem vazar segredo", async () => {
  const store = await fakeStore({ ...ok, [PUBLISH]: () => [403, "negado para TOKEN-DE-ACESSO e REFRESH-SECRETO e SEGREDO-CLIENTE"], "POST /token": () => [200, { access_token: "TOKEN-DE-ACESSO" }] });
  try {
    await assert.rejects(publish(options(store)), (e) => /HTTP 403/.test(e.message) && secretsInOutput.every((s) => !e.message.includes(s)) && e.message.includes("[removido]"));
  } finally { store.close(); }
  const denied = await fakeStore({ "POST /token": () => [400, { error: "invalid_grant" }] });
  try {
    await assert.rejects(publish(options(denied)), /renovar o acesso: HTTP 400/);
    assert.equal(denied.calls.length, 1);
  } finally { denied.close(); }
  const noToken = await fakeStore({ "POST /token": () => [200, {}] });
  try { await assert.rejects(publish(options(noToken)), /não trouxe o token/); } finally { noToken.close(); }
});

test("loja: a simulação não faz nenhuma chamada", async () => {
  const store = await fakeStore(ok);
  const lines = [];
  try {
    assert.deepEqual(await publish(options(store, { dryRun: true, log: (l) => lines.push(l) })), { dryRun: true });
    assert.equal(store.calls.length, 0);
    assert.match(lines.join("\n"), /simulação.*STAGED_PUBLISH/s);
  } finally { store.close(); }
});
