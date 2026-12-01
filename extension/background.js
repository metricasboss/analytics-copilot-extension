import { summarizeAxTree } from "./lib/snapshot.js";
import { collectDesign, formatDesign } from "./lib/design.js";

const HOST = "com.metricasboss.copilot_bridge";
let port = null;
let ready = null; // Promise que resolve quando o host está de pé
let sharedTabId = null;
let activity = []; // só em memória

// Só estes comandos existem. Não há CDP livre.
const COMMANDS = {
  async page_snapshot(tabId) {
    const { nodes } = await chrome.debugger.sendCommand({ tabId }, "Accessibility.getFullAXTree");
    const tab = await chrome.tabs.get(tabId);
    const url = tab.url ? new URL(tab.url) : null;
    return `URL: ${url ? url.origin + url.pathname : "(sem acesso)"}\n${summarizeAxTree(nodes)}`;
  },
  async extract_design(tabId) {
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId }, func: collectDesign });
    return formatDesign(result);
  },
};

async function badge(text, title) {
  await chrome.action.setBadgeText({ text });
  await chrome.action.setTitle({ title });
}

function connectHost() {
  if (ready) return ready;
  ready = new Promise((resolve, reject) => {
    const current = chrome.runtime.connectNative(HOST);
    port = current;
    const timer = setTimeout(() => {
      current.disconnect();
      port = null;
      ready = null;
      reject(new Error("o host não respondeu"));
    }, 4000);
    current.onMessage.addListener(async ({ type, id, command }) => {
      if (type === "ready") {
        clearTimeout(timer);
        return resolve();
      }
      try {
        if (!Object.hasOwn(COMMANDS, command)) throw new Error(`comando desconhecido: ${command}`);
        if (sharedTabId === null) throw new Error("Nenhuma aba compartilhada: abra a extensão e compartilhe uma aba.");
        const result = await COMMANDS[command](sharedTabId);
        activity = [{ command, at: Date.now() }, ...activity].slice(0, 5);
        current.postMessage({ id, result });
      } catch (e) {
        current.postMessage({ id, error: String(e.message ?? e) });
      }
    });
    current.onDisconnect.addListener(() => {
      const reason = chrome.runtime.lastError?.message ?? "host encerrado";
      clearTimeout(timer);
      port = null;
      ready = null;
      reject(new Error(reason));
      stopSharing(`Ponte caiu: ${reason}`);
    });
  });
  return ready;
}

async function stopSharing(title = "Analytics Copilot") {
  const tabId = sharedTabId;
  sharedTabId = null;
  activity = [];
  if (tabId !== null) await chrome.debugger.detach({ tabId }).catch(() => {});
  await badge("", title);
}

const describe = (tab) => ({
  title: tab?.title ?? "",
  host: tab?.url ? new URL(tab.url).host : "",
});

const activeTab = async () => (await chrome.tabs.query({ active: true, currentWindow: true }))[0];

async function state() {
  try {
    await connectHost();
  } catch (e) {
    return { connected: false, reason: e.message };
  }
  if (sharedTabId === null) return { connected: true, sharing: false, tab: describe(await activeTab()) };
  const tab = await chrome.tabs.get(sharedTabId).catch(() => null);
  return { connected: true, sharing: true, tab: describe(tab), activity };
}

const ACTIONS = {
  state,
  async share() {
    await connectHost();
    const tab = await activeTab();
    await stopSharing();
    await chrome.debugger.attach({ tabId: tab.id }, "1.3");
    sharedTabId = tab.id;
    await badge("ON", "Aba compartilhada com o agente");
    return state();
  },
  async stop() {
    await stopSharing();
    return state();
  },
};

// Só o popup desta extensão manda mensagens (não há externally_connectable).
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !Object.hasOwn(ACTIONS, message?.type)) return false;
  ACTIONS[message.type]().then(reply, (e) => reply({ error: String(e.message ?? e) }));
  return true;
});

chrome.debugger.onDetach.addListener((source) => {
  if (source.tabId === sharedTabId) {
    sharedTabId = null;
    activity = [];
    badge("", "Compartilhamento encerrado");
  }
});
