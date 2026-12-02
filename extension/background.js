import { summarizeAxTree } from "./lib/snapshot.js";
import { collectDesign, formatDesign } from "./lib/design.js";
import { hideOverlay, showOverlay } from "./lib/overlay.js";
import { readHeadingText } from "./lib/headings.js";
import { collectStack, formatStack, globalNames, resolveStack } from "./lib/stack.js";
import { collectMenus, formatMenus } from "./lib/menus.js";
import { collectCopy, formatCopy } from "./lib/copy.js";
import { formatJourney, startRecording } from "./lib/journey.js";
import { scrub, scrubPage } from "./lib/url.js";
import { assetsCapture, journeyCapture, overviewCapture } from "./lib/capture.js";
import { exportJson } from "./lib/export.js";
import { captureAssets } from "./lib/assets.js";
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
  // Capturas estruturadas (JSON) para o app: ele valida e grava o artifact.
  async capture_journey() {
    return journeyCapture(recording);
  },
  async capture_overview(tabId) {
    const run = async (func, extra = {}) =>
      (await chrome.scripting.executeScript({ target: { tabId }, func, ...extra }))[0].result;
    const brand = scrub.brand(await run(collectBrand));
    const stack = scrub.stack(await run(collectStack, { world: "MAIN", args: [globalNames()] }));
    return overviewCapture({ url: stack.url, brand: resolveBrand(brand), stack: resolveStack(stack) });
  },
  // Imagens da marca: os bytes que a aba já carregou, para o app guardar uma cópia.
  async capture_assets(tabId) {
    const raw = (await chrome.scripting.executeScript({ target: { tabId }, func: collectBrand }))[0].result;
    const send = (method, params) => chrome.debugger.sendCommand({ tabId }, method, params);
    await send("Page.enable");
    const brand = resolveBrand(raw);
    // Sem favicons: o Chrome os carrega fora da página e ler exigiria pedir de novo ao site.
    const { assets, notes } = await captureAssets({ logos: brand.logos, icons: [] }, send);
    return assetsCapture({ url: scrub.design({ url: (await chrome.tabs.get(tabId)).url }).url, assets, notes });
  },
  async page_snapshot(tabId) {
    const { nodes } = await chrome.debugger.sendCommand({ tabId }, "Accessibility.getFullAXTree");
    const headingText = await readHeadingText(nodes, (method, params) => chrome.debugger.sendCommand({ tabId }, method, params));
    const tab = await chrome.tabs.get(tabId);
    const url = tab.url ? new URL(tab.url) : null;
    return `URL: ${url ? scrubPage(url.origin + url.pathname) : "(sem acesso)"}\n${summarizeAxTree(nodes, { pageUrl: tab.url, headingText })}`;
  },
  async detect_stack(tabId) {
    // MAIN: precisa enxergar as variáveis globais. A função é fixa, do pacote.
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId }, world: "MAIN", func: collectStack, args: [globalNames()],
    });
    return formatStack(resolveStack(scrub.stack(result)));
  },
  async extract_design(tabId) {
    const run = async (func) => (await chrome.scripting.executeScript({ target: { tabId }, func }))[0].result;
    const [design, brand] = [await run(collectDesign), await run(collectBrand)];
    const [components, images, menus] = [await run(collectComponents), await run(collectImages), await run(collectMenus)];
    const copy = await run(collectCopy);
    return [
      formatDesign(scrub.design(design), formatBrand(resolveBrand(scrub.brand(brand)))),
      formatCopy(scrub.copy(copy)), formatMenus(scrub.menus(menus)), formatComponents(components), formatImages(scrub.images(images)),
    ].join("\n");
  },
};

const WORKING = {
  page_snapshot: "Analytics Copilot está lendo a página…",
  extract_design: "Analytics Copilot está extraindo o design…",
  detect_stack: "Analytics Copilot está identificando a plataforma…",
  capture_overview: "Analytics Copilot está capturando a visão geral…",
  capture_assets: "Analytics Copilot está lendo as imagens da marca…",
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

// O selo é só da aba compartilhada: em outra aba, "REC" daria a entender que
// ela está sendo gravada.
const DEFAULT_TITLE = "Analytics Copilot";
let marked = null; // { tabId, text, title }

const paint = async ({ tabId, text, title }) => {
  await chrome.action.setBadgeText({ text, tabId }).catch(() => {});
  await chrome.action.setTitle({ title, tabId }).catch(() => {}); // a aba pode ter fechado
};

async function badge(tabId, text, title) {
  if (marked && marked.tabId !== tabId) await paint({ tabId: marked.tabId, text: "", title: DEFAULT_TITLE });
  if (tabId === null) {
    marked = null;
    return;
  }
  marked = text ? { tabId, text, title } : null;
  await paint({ tabId, text, title });
}

// O Chrome zera o selo por aba quando ela navega: repintar.
chrome.tabs.onUpdated.addListener((tabId) => {
  if (marked?.tabId === tabId) paint(marked);
});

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
    }, 5000);
    current.onMessage.addListener(async ({ type, id, command, reason }) => {
      if (type === "unavailable") {
        clearTimeout(timer);
        current.disconnect();
        port = null;
        ready = null;
        return reject(new Error(String(reason)));
      }
      if (type === "ready") {
        clearTimeout(timer);
        return resolve();
      }
      try {
        if (!Object.hasOwn(COMMANDS, command)) throw new Error(`comando desconhecido: ${command}`);
        // O relatório está na memória: não depende de aba compartilhada.
        const fromMemory = command === "journey_report" || command === "capture_journey";
        if (!fromMemory && sharedTabId === null) {
          throw new Error("Nenhuma aba compartilhada: abra a extensão e compartilhe uma aba.");
        }
        const tabId = sharedTabId;
        // O relatório não lê a página: sem animação.
        const result = fromMemory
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
      // A ponte é opcional: perdê-la não desfaz o compartilhamento da aba.
      reject(new Error(reason));
    });
  });
  return ready;
}

async function stopSharing() {
  const tabId = sharedTabId;
  sharedTabId = null;
  activity = [];
  await recording?.stop();
  if (tabId !== null) await chrome.debugger.detach({ tabId }).catch(() => {});
  await badge(null);
}

const describe = (tab) => ({
  title: tab?.title ?? "",
  host: tab?.url ? new URL(tab.url).host : "",
});

const activeTab = async () => (await chrome.tabs.query({ active: true, currentWindow: true }))[0];

// A ponte (app ou Claude Code) é opcional: sem ela a extensão exporta à mão.
async function bridgeState() {
  try {
    await connectHost();
    return { bridge: true };
  } catch (e) {
    return { bridge: false, bridgeReason: String(e.message ?? e) };
  }
}

async function state() {
  const { bridge, bridgeReason } = await bridgeState();
  const saved = recording
    ? { pages: recording.pages.length, events: recording.events.length, running: !recording.stoppedAt }
    : null;
  if (sharedTabId === null) return { bridge, bridgeReason, sharing: false, tab: describe(await activeTab()), saved };
  const tab = await chrome.tabs.get(sharedTabId).catch(() => null);
  const current = await activeTab();
  const otherTab = current && current.id !== sharedTabId ? describe(current) : null;
  return { bridge, bridgeReason, sharing: true, tab: describe(tab), otherTab, activity, saved };
}

const ACTIONS = {
  state,
  async share() {
    const tab = await activeTab();
    await stopSharing();
    await chrome.debugger.attach({ tabId: tab.id }, "1.3");
    sharedTabId = tab.id;
    await badge(tab.id, "ON", "Aba compartilhada");
    return state();
  },
  // Exportação manual: o texto volta ao popup, que copia ou baixa. Nada sai da extensão.
  async export({ kind }) {
    if (!["design", "journey", "json"].includes(kind)) throw new Error("Tipo de exportação desconhecido.");
    if (kind === "journey") {
      if (!recording) throw new Error("Nenhuma jornada gravada. Grave uma jornada antes de exportar.");
      return { export: { kind, text: formatJourney(recording) } };
    }
    if (sharedTabId === null) throw new Error("Compartilhe uma aba antes de exportar.");
    const tabId = sharedTabId;
    if (kind === "design") {
      const text = await withOverlay(tabId, "extract_design", () => COMMANDS.extract_design(tabId));
      return { export: { kind, text } };
    }
    const overview = await withOverlay(tabId, "capture_overview", () => COMMANDS.capture_overview(tabId));
    return { export: { kind, ...exportJson(overview, recording ? journeyCapture(recording) : null) } };
  },
  async focus() {
    if (sharedTabId !== null) await chrome.tabs.update(sharedTabId, { active: true });
    return state();
  },
  async record() {
    if (sharedTabId === null) throw new Error("Compartilhe uma aba antes de gravar.");
    await recording?.stop();
    const tab = await chrome.tabs.get(sharedTabId);
    await startRecording(cdp(sharedTabId), tab.url ?? "", (created) => (recording = created));
    await badge(sharedTabId, "REC", "Gravando a jornada nesta aba");
    return state();
  },
  async finish() {
    await recording?.stop();
    await badge(sharedTabId, "ON", "Aba compartilhada");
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
  // Tipos de exportação só entram por "export": o tipo da mensagem nunca é um comando livre.
  ACTIONS[message.type](message).then(reply, (e) => reply({ error: String(e.message ?? e) }));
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
    badge(null);
  }
});
