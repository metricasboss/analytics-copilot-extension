import os from "node:os";
import path from "node:path";

export const BRIDGE_DIR = process.env.AC_BRIDGE_DIR ?? path.join(os.homedir(), ".analytics-copilot-bridge");
export const SOCKET_PATH = path.join(BRIDGE_DIR, "bridge.sock");

// Uma mensagem JSON por linha (socket e MCP).
export function onJsonLines(stream, handler) {
  let buf = "";
  stream.setEncoding("utf8");
  stream.on("data", (chunk) => {
    buf += chunk;
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      if (!line.trim()) continue;
      try {
        handler(JSON.parse(line));
      } catch (e) {
        process.stderr.write(`mensagem inválida: ${e.message}\n`);
      }
    }
  });
}

// Native Messaging: 4 bytes (tamanho, little-endian) + JSON.
export function encodeNative(msg) {
  const body = Buffer.from(JSON.stringify(msg));
  const head = Buffer.alloc(4);
  head.writeUInt32LE(body.length);
  return Buffer.concat([head, body]);
}

export function onNative(stream, handler) {
  let buf = Buffer.alloc(0);
  stream.on("data", (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 4 && buf.length >= 4 + buf.readUInt32LE(0)) {
      const end = 4 + buf.readUInt32LE(0);
      const msg = JSON.parse(buf.subarray(4, end).toString("utf8"));
      buf = buf.subarray(end);
      handler(msg);
    }
  });
}
