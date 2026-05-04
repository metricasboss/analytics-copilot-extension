// background.js — Analytics Copilot extension service worker
const SERVER_URL = "http://localhost:9876/capture";

chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id) return;
  await captureAndSend(tab, false);
});

async function captureAndSend(tab, isVariantResult) {
  let screenshot;
  try {
    screenshot = await chrome.tabs.captureVisibleTab(tab.windowId, {
      format: "png",
    });
  } catch (e) {
    console.error("[copilot] captureVisibleTab failed:", e);
    return;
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
    return;
  }

  if (response && response.pending_script && !isVariantResult) {
    await applyPendingScript(tab, response.pending_script);
  }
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
