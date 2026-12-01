// Aberto pelo Chrome. Liga o socket local (servidor MCP) à extensão (stdio).
import fs from "node:fs";
import net from "node:net";
import { BRIDGE_DIR, SOCKET_PATH, encodeNative, onJsonLines, onNative } from "./framing.mjs";

fs.mkdirSync(BRIDGE_DIR, { recursive: true, mode: 0o700 });
fs.chmodSync(BRIDGE_DIR, 0o700);
fs.rmSync(SOCKET_PATH, { force: true }); // sobra de um host que morreu

const pending = new Map(); // id interno -> { socket, id original }
let next = 0;

onNative(process.stdin, ({ id, ...reply }) => {
  const req = pending.get(id);
  if (!req) return;
  pending.delete(id);
  req.socket.write(JSON.stringify({ id: req.id, ...reply }) + "\n");
});

const server = net.createServer((socket) => {
  socket.on("error", () => {});
  onJsonLines(socket, ({ id, command }) => {
    pending.set(++next, { socket, id });
    process.stdout.write(encodeNative({ id: next, command }));
  });
});
server.listen(SOCKET_PATH, () => {
  fs.chmodSync(SOCKET_PATH, 0o600);
  process.stdout.write(encodeNative({ type: "ready" }));
});

process.stdin.on("end", () => {
  server.close();
  process.exit(0);
});
