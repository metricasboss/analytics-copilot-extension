import { summarizeAxTree } from "./lib/snapshot.js";
import { collectDesign, formatDesign } from "./lib/design.js";
import { hideOverlay, showOverlay } from "./lib/overlay.js";
import { readHeadingText } from "./lib/headings.js";
import { collectStack, formatStack, globalNames, resolveStack } from "./lib/stack.js";
import { collectMenus, formatMenus } from "./lib/menus.js";
import { collectCopy, formatCopy } from "./lib/copy.js";
import { formatJourney, startRecording } from "./lib/journey.js";
import { collectBrand, formatBrand, resolveBrand } from "./lib/brand.js";
import { collectImages, formatImages } from "./lib/images.js";
import { collectComponents, formatComponents } from "./lib/components.js";

const HOST = "com.metricasboss.copilot_bridge";
let port = null;
let ready = null; // Promise que resolve quando o host está de pé
let sharedTabId = null;
let activity = []; // só em memória
let recording = null; // última jornada gravada, só em memória

const cdp = (tabId) => (method, params) => chrome.debugger.sendCommand({ tabId }, method, params);

// Só estes comandos existem. Não há CDP livre.
const COMMANDS = {
  async journey_report() {
    return formatJourney(recording);
  },
  async page_snapshot(tabId) {
    const { nodes } = await chrome.debugger.sendCommand({ tabId }, "Accessibility.getFullAXTree");
    const headingText = await readHeadingText(nodes, (method, params) => chrome.debugger.sendCommand({ tabId }, method, params));
    const tab = await chrome.tabs.get(tabId);
    const url = tab.url ? new URL(tab.url) : null;
    return `URL: ${url ? url.origin + url.pathname : "(sem acesso)"}\n${summarizeAxTree(nodes, { pageUrl: tab.url, headingText })}`;
  },
  async detect_stack(tabId) {
    // MAIN: precisa enxergar as variáveis globais. A função é fixa, do pacote.
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId }, world: "MAIN", func: collectStack, args: [globalNames()],
    });
    return formatStack(resolveStack(result));
  },
  async extract_design(tabId) {
    const run = async (func) => (await chrome.scripting.executeScript({ target: { tabId }, func }))[0].result;
    const [design, brand] = [await run(collectDesign), await run(collectBrand)];
    const [components, images, menus] = [await run(collectComponents), await run(collectImages), await run(collectMenus)];
    const copy = await run(collectCopy);
    return [formatDesign(design, formatBrand(resolveBrand(brand))), formatCopy(copy), formatMenus(menus), formatComponents(components), formatImages(images)].join("\n");
  },
};

const WORKING = {
  page_snapshot: "Analytics Copilot está lendo a página…",
  extract_design: "Analytics Copilot está extraindo o design…",
  detect_stack: "Analytics Copilot está identificando a plataforma…",
};

// O overlay é enfeite: se não der para injetar, o comando roda do mesmo jeito.
// A resposta não espera a animação terminar.
async function withOverlay(tabId, command, run) {
  const inject = (func, arg) => chrome.scripting.executeScript({ target: { tabId }, func, args: [arg] }).catch(() => {});
  await inject(showOverlay, WORKING[command]);
  try {
    return await run();
  } finally {
    inject(hideOverlay, 1800);
  }
}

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
        // O relatório está na memória: não depende de aba compartilhada.
        if (command !== "journey_report" && sharedTabId === null) {
          throw new Error("Nenhuma aba compartilhada: abra a extensão e compartilhe uma aba.");
        }
        const tabId = sharedTabId;
        // O relatório não lê a página: sem animação.
        const result = command === "journey_report"
          ? await COMMANDS[command](tabId)
          : await withOverlay(tabId, command, () => COMMANDS[command](tabId));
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
  await recording?.stop();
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
  const saved = recording
    ? { pages: recording.pages.length, events: recording.events.length, running: !recording.stoppedAt }
    : null;
  if (sharedTabId === null) return { connected: true, sharing: false, tab: describe(await activeTab()), saved };
  const tab = await chrome.tabs.get(sharedTabId).catch(() => null);
  return { connected: true, sharing: true, tab: describe(tab), activity, saved };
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
  async record() {
    if (sharedTabId === null) throw new Error("Compartilhe uma aba antes de gravar.");
    await recording?.stop();
    const tab = await chrome.tabs.get(sharedTabId);
    await startRecording(cdp(sharedTabId), tab.url ?? "", (created) => (recording = created));
    await badge("REC", "Gravando a jornada");
    return state();
  },
  async finish() {
    await recording?.stop();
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

chrome.debugger.onEvent.addListener((source, method, params) => {
  if (source.tabId === sharedTabId) recording?.onCdp(method, params);
});

chrome.debugger.onDetach.addListener((source) => {
  if (source.tabId === sharedTabId) {
    if (recording && !recording.stoppedAt) recording.stoppedAt = Date.now();
    sharedTabId = null;
    activity = [];
    badge("", "Compartilhamento encerrado");
  }
});
