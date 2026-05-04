// popup.js
const statusEl = document.getElementById("status");

async function checkConnection() {
  try {
    const res = await fetch("http://localhost:9876/capture", {
      method: "OPTIONS",
    });
    if (res.ok || res.status === 405) {
      statusEl.className = "status ok";
      statusEl.textContent = "✓ Copilot conectado";
    } else {
      statusEl.className = "status err";
      statusEl.textContent = `✗ Resposta inesperada (${res.status})`;
    }
  } catch (e) {
    statusEl.className = "status err";
    statusEl.textContent = "✗ Copilot não está rodando";
  }
}

checkConnection();
