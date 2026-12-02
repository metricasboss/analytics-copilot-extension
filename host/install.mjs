// Registra o host no Chrome (macOS). Uso: node host/install.mjs <ID da extensão>
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BRIDGE_DIR } from "./framing.mjs";

const extensionId = process.argv[2];
if (!/^[a-p]{32}$/.test(extensionId ?? "")) {
  console.error("Uso: node host/install.mjs <ID da extensão, em chrome://extensions>");
  process.exit(1);
}
if (process.platform !== "darwin") {
  console.error("A prova só cobre macOS.");
  process.exit(1);
}

const here = path.dirname(fileURLToPath(import.meta.url));
fs.mkdirSync(BRIDGE_DIR, { recursive: true, mode: 0o700 });

// O Chrome abre o host com PATH mínimo: o caminho do Node vai absoluto.
const launcher = path.join(BRIDGE_DIR, "native-host.sh");
fs.writeFileSync(launcher, `#!/bin/sh\nexec "${process.execPath}" "${path.join(here, "native-host.mjs")}"\n`, { mode: 0o700 });

const dir = path.join(os.homedir(), "Library/Application Support/Google/Chrome/NativeMessagingHosts");
fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, "com.metricasboss.copilot_bridge.json");
fs.writeFileSync(
  file,
  JSON.stringify(
    {
      name: "com.metricasboss.copilot_bridge",
      description: "Analytics Copilot Bridge",
      path: launcher,
      type: "stdio",
      allowed_origins: [`chrome-extension://${extensionId}/`],
    },
    null,
    2,
  ),
);
console.log(`Host registrado em ${file}`);
