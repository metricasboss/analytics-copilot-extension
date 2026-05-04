// background.js — Analytics Copilot extension service worker
const SERVER_URL = "http://localhost:9876/capture";
const STATUS_CHECK_INTERVAL_MS = 30_000;

// ── Capture flow ──────────────────────────────────────────────────────

chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id) return;
  await flashBadge("…", "#9b9a97");
  const ok = await captureAndSend(tab, false);
  if (ok) {
    await flashBadge("✓", "#2b6e3f", 1500);
  } else {
    await setBadgeOffline();
  }
});

async function captureAndSend(tab, isVariantResult) {
  let screenshot;
  try {
    screenshot = await chrome.tabs.captureVisibleTab(tab.windowId, {
      format: "png",
    });
  } catch (e) {
    console.error("[copilot] captureVisibleTab failed:", e);
    return false;
  }

  let html = "";
  try {
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => document.documentElement.outerHTML,
    });
    html = result || "";
  } catch (e) {
    console.error("[copilot] executeScript html failed:", e);
  }

  let response;
  try {
    const res = await fetch(SERVER_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: tab.url || "",
        title: tab.title || "",
        html,
        screenshot,
        is_variant_result: isVariantResult,
      }),
    });
    response = await res.json();
  } catch (e) {
    console.error("[copilot] POST /capture failed:", e);
    return false;
  }

  if (response && response.pending_script && !isVariantResult) {
    await applyPendingScript(tab, response.pending_script);
  }
  return true;
}

async function applyPendingScript(tab, scriptCode) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (code) => {
        try {
          new Function(code)();
          return null;
        } catch (e) {
          return String(e);
        }
      },
      args: [scriptCode],
    });
  } catch (e) {
    console.error("[copilot] script execution failed:", e);
  }

  await new Promise((r) => setTimeout(r, 800));
  await captureAndSend(tab, true);
}

// ── Status indicator (badge) ──────────────────────────────────────────

async function checkConnection() {
  try {
    const res = await fetch(SERVER_URL, { method: "OPTIONS" });
    return res.ok || res.status === 405;
  } catch {
    return false;
  }
}

async function setBadgeConnected() {
  await chrome.action.setBadgeText({ text: "" });
  await chrome.action.setTitle({
    title: "Enviar página para o Analytics Copilot",
  });
}

async function setBadgeOffline() {
  await chrome.action.setBadgeText({ text: "!" });
  await chrome.action.setBadgeBackgroundColor({ color: "#c4554d" });
  await chrome.action.setBadgeTextColor({ color: "#ffffff" });
  await chrome.action.setTitle({
    title: "Copilot não está rodando — abra o app primeiro",
  });
}

async function flashBadge(text, color, durationMs) {
  await chrome.action.setBadgeText({ text });
  await chrome.action.setBadgeBackgroundColor({ color });
  await chrome.action.setBadgeTextColor({ color: "#ffffff" });
  if (durationMs) {
    setTimeout(async () => {
      const ok = await checkConnection();
      if (ok) await setBadgeConnected();
      else await setBadgeOffline();
    }, durationMs);
  }
}

async function refreshStatus() {
  const ok = await checkConnection();
  if (ok) await setBadgeConnected();
  else await setBadgeOffline();
}

// Initial check + periodic refresh via alarms (service worker safe)
chrome.runtime.onInstalled.addListener(() => {
  console.log("[copilot] onInstalled fired");
  refreshStatus();
});
chrome.runtime.onStartup.addListener(() => {
  console.log("[copilot] onStartup fired");
  refreshStatus();
});
chrome.alarms.create("copilot-status-check", {
  periodInMinutes: 1, // Chrome MV3 minimum
});
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "copilot-status-check") refreshStatus();
});

// Run check immediately on every service worker boot.
// Service workers can be killed and restarted; this ensures the badge is
// fresh whenever the worker comes back to life.
refreshStatus();
