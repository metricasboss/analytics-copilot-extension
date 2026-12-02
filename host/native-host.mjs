// Aberto pelo Chrome. Liga o socket local (servidores MCP) à extensão (stdio).
// Todos os clientes passam por aqui: é aqui que vale "um comando por vez".
// Isso NÃO autentica outros processos do mesmo usuário.
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { BRIDGE_DIR, SOCKET_PATH, encodeNative, onJsonLines, onNative } from "./framing.mjs";

const COMMAND_TIMEOUT_MS = Number(process.env.AC_BRIDGE_TIMEOUT_MS) || 25_000;
// Ao recarregar a extensão, o host antigo leva um instante para sair.
const TAKEOVER_WAIT_MS = Number(process.env.AC_BRIDGE_TAKEOVER_MS) || 2_000;
const LOCK_PATH = path.join(BRIDGE_DIR, "bridge.lock");

fs.mkdirSync(BRIDGE_DIR, { recursive: true, mode: 0o700 });
fs.chmodSync(BRIDGE_DIR, 0o700);

const toExtension = (message) => process.stdout.write(encodeNative(message));

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
};

// Dono do socket: quem cria o lockfile. Lock de processo morto é reaproveitado.
function tryLock() {
  try {
    fs.writeFileSync(LOCK_PATH, String(process.pid), { flag: "wx", mode: 0o600 });
    return true;
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
    let owner = 0;
    try { owner = Number(fs.readFileSync(LOCK_PATH, "utf8")); } catch { return false; }
    // Lock vazio é de quem está criando agora: não remover.
    if (owner && !alive(owner)) fs.rmSync(LOCK_PATH, { force: true });
    return false;
  }
}

const answers = () =>
  new Promise((resolve) => {
    const probe = net.connect(SOCKET_PATH);
    probe.on("connect", () => { probe.destroy(); resolve(true); });
    probe.on("error", () => resolve(false));
  });

let owner = false;
function release() {
  if (!owner) return;
  owner = false;
  let current = 0;
  try { current = Number(fs.readFileSync(LOCK_PATH, "utf8")); } catch { return; }
  if (current !== process.pid) return; // não é mais nosso: não apagar nada
  fs.rmSync(SOCKET_PATH, { force: true });
  fs.rmSync(LOCK_PATH, { force: true });
}

let busy = null; // { socket, id, internal, timer }
let next = 0;

function finish(reply) {
  if (!busy) return;
  clearTimeout(busy.timer);
  busy.socket.write(JSON.stringify({ id: busy.id, ...reply }) + "\n");
  busy = null;
}

onNative(process.stdin, ({ id, ...reply }) => {
  if (busy?.internal === id) finish(reply);
});

const server = net.createServer((socket) => {
  socket.on("error", () => {});
  onJsonLines(socket, ({ id, command }) => {
    if (busy) {
      socket.write(JSON.stringify({ id, error: "busy: a ponte está atendendo outro pedido. Tente de novo em instantes." }) + "\n");
      return;
    }
    const internal = ++next;
    const timer = setTimeout(() => finish({ error: "A extensão não respondeu dentro do prazo." }), COMMAND_TIMEOUT_MS);
    busy = { socket, id, internal, timer };
    toExtension({ id: internal, command });
  });
});

async function start() {
  const deadline = Date.now() + TAKEOVER_WAIT_MS;
  while (true) {
    // Socket respondendo é de alguém vivo, mesmo sem lockfile (host antigo).
    if (!(await answers()) && tryLock()) break;
    if (Date.now() > deadline) {
      toExtension({ type: "unavailable", reason: "outra ponte está ativa (outra janela ou perfil do Chrome)" });
      process.stdin.destroy();
      process.exitCode = 1;
      return;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  owner = true;
  fs.rmSync(SOCKET_PATH, { force: true }); // sobra de um host que morreu
  server.listen(SOCKET_PATH, () => {
    fs.chmodSync(SOCKET_PATH, 0o600);
    toExtension({ type: "ready" });
  });
}

function shutdown() {
  release();
  process.exit(0);
}
process.stdin.on("end", shutdown);
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
process.on("exit", release);

await start();
