// popup.js
const statusEl = document.getElementById("status");
const statusTextEl = document.getElementById("status-text");

function setStatus(state, text) {
  statusEl.className = `status ${state}`;
  statusTextEl.textContent = text;
}

async function checkConnection() {
  try {
    const res = await fetch("http://localhost:9876/capture", {
      method: "OPTIONS",
    });
    if (res.ok || res.status === 405) {
      setStatus("ok", "Conectado");
    } else {
      setStatus("err", `Resposta inesperada (${res.status})`);
    }
  } catch (e) {
    setStatus("err", "Copilot não está rodando");
  }
}

checkConnection();
