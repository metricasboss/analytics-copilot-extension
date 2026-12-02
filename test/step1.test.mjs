import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import net from "node:net";
import path from "node:path";
import { spawn } from "node:child_process";
import { encodeNative, onJsonLines, onNative } from "../host/framing.mjs";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const hostPath = new URL("../host/native-host.mjs", import.meta.url).pathname;

// Host de verdade com uma "extensão" falsa; reply decide se e quando responder.
function startHost(t, dir, reply, env = {}) {
  const child = spawn(process.execPath, [hostPath], { env: { ...process.env, AC_BRIDGE_DIR: dir, ...env } });
  t.after(() => child.kill());
  const messages = [];
  onNative(child.stdout, (m) => {
    messages.push(m);
    if (!m.type) reply?.(m, (result) => child.stdin.write(encodeNative({ id: m.id, result })));
  });
  child.exited = new Promise((r) => child.on("exit", r));
  child.messages = messages;
  return child;
}

async function until(check, ms = 5000) {
  for (const end = Date.now() + ms; Date.now() < end; await wait(25)) if (check()) return true;
  return false;
}

const call = (dir, command) =>
  new Promise((resolve, reject) => {
    const socket = net.connect(path.join(dir, "bridge.sock"));
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error(`sem resposta para ${command}`));
    }, 2000);
    socket.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    onJsonLines(socket, (m) => {
      clearTimeout(timer);
      socket.destroy();
      resolve(m);
    });
    socket.on("connect", () => socket.write(JSON.stringify({ id: 1, command }) + "\n"));
  });

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "acb-"));
const ready = (host) => until(() => host.messages.some((m) => m.type === "ready"));

test("host: um comando por vez; o segundo recebe busy e depois a vez é liberada", async (t) => {
  const dir = tmp();
  const host = startHost(t, dir, (m, answer) => setTimeout(() => answer(`ok:${m.command}`), 300));
  assert.ok(await ready(host));
  const first = call(dir, "a");
  await wait(60);
  assert.match((await call(dir, "b")).error, /busy/);
  assert.equal((await first).result, "ok:a");
  assert.equal((await call(dir, "c")).result, "ok:c");
});

test("host: comando sem resposta libera a vez depois do prazo", async (t) => {
  const dir = tmp();
  const host = startHost(t, dir, (m, answer) => m.command !== "trava" && answer(m.command), { AC_BRIDGE_TIMEOUT_MS: "200" });
  assert.ok(await ready(host));
  assert.match((await call(dir, "trava")).error, /prazo/);
  assert.equal((await call(dir, "depois")).result, "depois");
});

test("host: um segundo host não toma o socket de um vivo, e sair não apaga o socket alheio", async (t) => {
  const dir = tmp();
  const first = startHost(t, dir, (m, answer) => answer("primeiro"));
  assert.ok(await ready(first));
  const second = startHost(t, dir, (m, answer) => answer("segundo"), { AC_BRIDGE_TAKEOVER_MS: "400" });
  assert.ok(await until(() => second.exitCode !== null), "o segundo deveria sair");
  assert.ok(second.messages.some((m) => m.type === "unavailable"), "deveria avisar a extensão");
  assert.ok(!second.messages.some((m) => m.type === "ready"));
  assert.equal((await call(dir, "x")).result, "primeiro");
});

test("host: socket órfão de um host morto é reaproveitado", async (t) => {
  const dir = tmp();
  const dead = startHost(t, dir);
  assert.ok(await ready(dead));
  dead.kill("SIGKILL");
  await dead.exited;
  assert.ok(fs.existsSync(path.join(dir, "bridge.sock")), "o socket fica para trás");
  const next = startHost(t, dir, (m, answer) => answer("novo"));
  assert.ok(await ready(next));
  assert.equal((await call(dir, "x")).result, "novo");
});

const { scrub, scrubAsset, scrubPage } = await import("../extension/lib/url.js");
const { overviewCapture, journeyCapture } = await import("../extension/lib/capture.js");
const { linkTarget } = await import("../extension/lib/snapshot.js");
const { createRecording } = await import("../extension/lib/journey.js");

test("endereço: área pessoal e identificadores saem; conteúdo fica legível", () => {
  assert.equal(scrubPage("https://l.com/account/orders/v1234567abc-01?t=x"), "https://l.com/account/orders/[página]");
  assert.equal(scrubPage("https://l.com/checkout/orderPlaced/AB99/joao-silva#/payment"), "https://l.com/checkout/orderPlaced/[página]/[página]#/payment");
  assert.equal(scrubPage("https://l.com/u/ana%40x.com/123.456.789-09/9f8e7d6c5b4a39281706f5e4d3c2b1a0"), "https://l.com/u/[página]/[página]/[página]");
  assert.equal(scrubPage("https://l.com/feminino/camiseta-basica-0201n1007s/p"), "https://l.com/feminino/camiseta-basica-0201n1007s/p");
  assert.equal(scrubPage("/pedido/PED-77/detalhe"), "/pedido/[página]/[página]");
  assert.equal(scrubPage("#planos"), "#planos");
  assert.equal(scrubPage("javascript:alert(1)"), "");
});

test("endereço de imagem continua abrindo, sem e-mail nem query", () => {
  assert.equal(scrubAsset("https://c.com/arquivos/ids/18765432-800/a.jpg?v=1"), "https://c.com/arquivos/ids/18765432-800/a.jpg");
  assert.equal(scrubAsset("https://c.com/avatar/ana%40x.com.png"), "https://c.com/avatar/[removido]");
});

test("os links e a saída de cada coletor passam pelo saneamento", () => {
  assert.equal(linkTarget("/account/orders/AB-123", "https://l.com/"), "/account/orders/[página]");
  assert.equal(scrub.design({ url: "https://l.com/pedido/XY9" }).url, "https://l.com/pedido/[página]");
  assert.equal(scrub.stack({ url: "https://l.com/u/1234567" }).url, "https://l.com/u/[página]");
  assert.equal(scrub.copy({ ctas: [{ destination: "/conta/joao" }] }).ctas[0].destination, "/conta/[página]");
  assert.equal(scrub.menus({ menus: [{ items: [{ path: "/account/maria", children: [{ path: "/perfil/ze", children: [] }] }] }] }).menus[0].items[0].children[0].path, "/perfil/[página]");
});

const piiLike = (value, path = "") =>
  value && typeof value === "object"
    ? Object.entries(value).flatMap(([k, v]) => [
        ...(!Array.isArray(value) && /(name|nome|address|endereco|phone|email|document)$/i.test(k) ? [path + k] : []),
        ...piiLike(v, `${path}${k}.`),
      ])
    : [];

test("captura: JSON com protocolo, sem chaves que o filtro de PII mascara e sem textos da página", () => {
  const overview = JSON.parse(overviewCapture({
    url: "https://l.com/",
    brand: { name: { value: "Loja", confidence: "alta", evidence: ["og:site_name"] }, colors: [], icons: [], roles: { "títulos": "Sora" },
      logos: [{ kind: "imagem", url: "https://l.com/l.svg", label: "Olá Maria", size: "10×10" }] },
    stack: { found: [{ category: "Plataforma", name: "VTEX", confidence: "alta", ids: [], evidence: ["global"] }] },
  }, 0));
  assert.deepEqual([overview.protocol, overview.kind, overview.source.host, overview.brand.label.value, overview.stack[0].label], [1, "overview", "l.com", "Loja", "VTEX"]);
  assert.deepEqual(piiLike(overview), []);
  assert.ok(!JSON.stringify(overview).includes("Maria"));

  let clock = 1000;
  const rec = createRecording(() => (clock += 5));
  rec.addPage("https://l.com/produto-secreto/p");
  rec.add({ name: "view_item", source: "dataLayer", params: { items: "array" }, items: 1, itemFields: ["item_id"], currency: "BRL", via: "push" });
  const journey = JSON.parse(journeyCapture(rec, 0));
  assert.deepEqual([journey.kind, journey.pages[0].url, journey.events[0].event, journey.plan.find((r) => r.event === "view_item").layer],
    ["journey", "https://l.com/[página]/p", "view_item", 1]);
  assert.deepEqual(piiLike(journey), []);
  assert.ok(!JSON.stringify(journey).includes("secreto"));
  assert.throws(() => journeyCapture(null), /Nenhuma jornada/);
});

test("endereço público não se perde: canal com @ e número de produto", () => {
  assert.equal(scrubPage("https://www.youtube.com/@metricasboss"), "https://www.youtube.com/@metricasboss");
  assert.equal(scrubPage("https://www.amazon.com.br/dp/6556950963"), "https://www.amazon.com.br/dp/6556950963");
  assert.equal(scrubPage("/livro/dp/9788550816500"), "/livro/dp/9788550816500");
  assert.equal(scrubPage("/camiseta/p/1234567"), "/camiseta/p/1234567");
  assert.equal(scrubAsset("https://c.com/img/logo@2x.png"), "https://c.com/img/logo@2x.png");
});

test("endereço: a exceção não abre brecha para e-mail, CPF, pedido ou área pessoal", () => {
  for (const url of ["/u/ana@example.com", "/u/ana%40example.com", "/u/@ana@example.com", "/dp/12345678901", "/p/123.456.789-09",
    "/account/dp/6556950963", "/pedido/p/1234567", "/checkout/p/1234567", "/rastreio/123456789", "/dp/x/123456789012345"]) {
    assert.match(scrubPage(url), /\[página\]/, url);
  }
  assert.equal(scrubAsset("https://c.com/avatar/ana@example.com.png"), "https://c.com/avatar/[removido]");
});

test("stack: arquivo do próprio site com nome de plataforma não é detecção", async () => {
  const { resolveStack } = await import("../extension/lib/stack.js");
  const raw = (addresses, extra = {}) => ({ url: "https://www.loja.test/", addresses, globals: [], cookies: [], ids: [], generator: "", ...extra });
  const names = (r) => resolveStack(r).found.map((f) => f.name);
  // o caminho carrega o nome do domínio, mas o servidor é o da própria loja
  assert.deepEqual(names(raw([
    "https://www.loja.test/img/nuvemshop.com.png", "https://www.loja.test/logos/posthog.com.svg", "https://www.loja.test/x/googletagmanager.com/gtm.js",
    "https://www.loja.test/a/vtexassets.com/b.js", "https://www.loja.test/hotjar.com/static.hotjar.com.js",
  ])), []);
  // o servidor certo continua sendo detectado
  assert.deepEqual(names(raw([
    "https://dcdn.mitiendanube.com/a.js", "https://acme.mitiendanube.com/x", "https://us.i.posthog.com/static/array.js", "https://assets.vtexassets.com/a.js",
    "https://static.hotjar.com/c/hotjar-1.js", "https://www.googletagmanager.com/gtm.js", "https://www.googletagmanager.com/gtag/js", "https://connect.facebook.net/en_US/fbevents.js",
  ])).sort(), ["Google Analytics 4", "Google Tag Manager", "Hotjar", "Meta Pixel", "Nuvemshop", "PostHog", "VTEX"]);
  // sinais por caminho, em qualquer servidor
  assert.deepEqual(names(raw(["https://www.loja.test/_next/static/chunks/a.js", "https://cdn.loja.test/cdn/shop/files/x.js", "https://www.loja.test/ingest/static/array.js"])).sort(), ["Next.js", "PostHog", "Shopify"]);
});
