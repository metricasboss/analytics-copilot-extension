const ICONS = {
  plug: "M9 3v5 M15 3v5 M6 8h12v3a6 6 0 0 1-12 0z M12 17v4",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  check: "M5 12l5 5 9-10",
  pulse: "M3 12h4l3-7 4 14 3-7h4",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z M9 12l2 2 4-4",
  stop: "M6 6h12v12H6z",
  page: "M6 3h8l4 4v14H6z M14 3v4h4",
  palette: "M12 3a9 9 0 1 0 0 18c2 0 1-3 2-4s7 1 7-5c0-5-4-9-9-9z M7.500 11h.1 M11 7.500h.1 M16 9h.1",
  refresh: "M20 12a8 8 0 1 1-2.500-6 M20 3v4h-4",
  external: "M14 4h6v6 M20 4l-9 9 M18 14v6H4V6h6",
  copy: "M8 8h11v13H8z M5 16V3h11",
  download: "M12 4v11 M7 11l5 5 5-5 M5 20h14",
};
const LABELS = { capture_overview: ["page", "Capturou a visão geral"], capture_journey: ["pulse", "Capturou a jornada"], journey_report: ["pulse", "Leu a jornada"], detect_stack: ["page", "Identificou a plataforma"], page_snapshot: ["eye", "Leu a página"], extract_design: ["palette", "Extraiu o design"] };
const root = document.getElementById("root");
const HELP_URL = "https://github.com/metricasboss/analytics-copilot-extension#ponte-opcional";

// Aviso da última exportação e, se o navegador recusou copiar sozinho, o texto
// pronto para um clique. Limpos assim que a pessoa faz outra coisa.
let notice = null;
let pending = null;

function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children); // texto da página entra como texto, nunca como HTML
  return node;
}

function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", ICONS[name]);
  svg.append(path);
  return svg;
}

function button(label, iconName, onClick, className) {
  const node = el("button", className, icon(iconName), label);
  node.addEventListener("click", () => {
    node.disabled = true;
    onClick();
  });
  return node;
}

const pageCard = (tab) =>
  el("div", "card", el("div", "", el("p", "title", tab.title || "Esta aba"), el("p", "muted", tab.host)));

function ago(at) {
  const minutes = Math.floor((Date.now() - at) / 60000);
  return minutes < 1 ? "agora" : `há ${minutes} min`;
}

const savedNote = (saved) =>
  el("p", "note", icon("pulse"), `Jornada guardada: ${saved.pages} página(s), ${saved.events} evento(s). O agente pode ler sem aba compartilhada. Ela se perde se o Chrome encerrar a extensão.`);

// Gravar de novo apaga a anterior: pede um segundo clique.
function recordButton(saved) {
  if (!saved) return button("Gravar jornada", "pulse", () => send("record"));
  const node = el("button", "secondary", icon("refresh"), "Gravar nova jornada");
  let confirmed = false;
  node.addEventListener("click", () => {
    if (confirmed) {
      node.disabled = true;
      return send("record");
    }
    confirmed = true;
    node.replaceChildren(icon("refresh"), "Clique de novo para apagar a anterior");
  });
  return node;
}

function journeyControls({ saved }) {
  if (saved?.running) {
    return [
      el("p", "note", icon("pulse"), `Gravando: ${saved.pages} página(s), ${saved.events} evento(s). Navegue normalmente. A extensão só observa.`),
      button("Atualizar contagem", "refresh", () => send("state"), "ghost"),
      button("Terminar gravação", "check", () => send("finish")),
    ];
  }
  return [
    ...(saved ? [savedNote(saved)] : []),
    el("p", "note", icon("shield"), "A jornada registra etapas, nomes de eventos e campos, sem os valores. Suas ações contam no analytics da loja. Não finalize uma compra real."),
    recordButton(saved),
  ];
}

function render(state) {
  if (state.error) {
    return root.replaceChildren(
      el("h1", "", icon("plug"), "Não deu certo"),
      el("p", "muted", state.error),
      button("Tentar de novo", "refresh", () => send("state")),
    );
  }
  if (!state.sharing) {
    return root.replaceChildren(
      ...(state.bridge ? [el("span", "pill ok", icon("check"), "Ponte conectada")] : []),
      el("h1", "", icon("eye"), "Compartilhar esta aba?"),
      pageCard(state.tab),
      ...(state.saved ? [savedNote(state.saved)] : []),
      el("p", "note", icon("shield"), `${state.bridge ? "A extensão e o agente conectado passam a ler" : "A extensão passa a ler"} o texto, os botões e o estilo desta página, inclusive dados pessoais visíveis. Ela não clica nem digita.`),
      button("Compartilhar aba", "eye", () => send("share")),
      bridgeNote(state),
    );
  }
  // Quem abre o popup em outra aba precisa saber que ela NÃO está compartilhada.
  if (state.otherTab) {
    const recording = state.saved?.running;
    return root.replaceChildren(
      el("span", "pill", icon("pulse"), recording ? "Gravando em outra aba" : "Compartilhando outra aba"),
      el("h1", "", icon("shield"), "Esta aba não está compartilhada"),
      el("p", "muted", recording ? "A gravação é da aba abaixo. O que você fizer aqui não entra na jornada." : "A extensão lê a aba abaixo, não esta."),
      pageCard(state.tab),
      button("Ir para a aba compartilhada", "external", () => send("focus")),
      ...(recording
        ? [
            el("p", "muted", "Para gravar nesta aba, termine a gravação atual antes."),
            button("Terminar gravação", "check", () => send("finish"), "secondary"),
          ]
        : [
            el("p", "note", icon("shield"), "Ao compartilhar esta aba, a extensão passa a ler o texto dela, inclusive dados pessoais visíveis."),
            button("Compartilhar esta aba no lugar", "eye", () => send("share"), "secondary"),
          ]),
      button("Parar de compartilhar", "stop", () => send("stop"), "ghost"),
    );
  }
  const rows = state.activity.map(({ command, at }) => {
    const [iconName, label] = LABELS[command] ?? ["page", command];
    return el("div", "row", icon(iconName), el("span", "", label), el("span", "", ago(at)));
  });
  if (!rows.length) rows.push(el("div", "muted", "O agente ainda não leu a página."));
  root.replaceChildren(
    el("span", "pill", icon("pulse"), "Compartilhando"),
    el("h1", "", icon("pulse"), state.bridge ? "O agente pode ler esta aba" : "Esta aba está compartilhada"),
    pageCard(state.tab),
    ...exportControls(state),
    ...(state.bridge ? [el("div", "card", ...rows)] : []),
    ...journeyControls(state),
    button("Parar de compartilhar", "stop", () => send("stop"), "secondary"),
    bridgeNote(state),
  );
}

// Sem a ponte, a extensão exporta à mão: copiar ou baixar, nada sai do computador.
function exportControls({ saved }) {
  const controls = [
    button("Copiar design.md", "copy", () => doExport("design")),
    ...(saved && !saved.running ? [button("Copiar relatório da jornada", "copy", () => doExport("journey"), "secondary")] : []),
    button("Baixar JSON", "download", () => doExport("json"), "secondary"),
    el("p", "note", icon("shield"), "O design.md inclui o texto visível da página (títulos, botões, menus). Confira antes de colar em uma IA. O JSON traz só marca, plataforma e jornada, sem esses textos."),
  ];
  if (pending) {
    controls.unshift(
      el("div", "card", el("div", "", el("p", "title", `${pending.label} pronto`), el("p", "muted", "O navegador não deixou copiar sozinho. Clique para copiar."))),
      button("Copiar", "copy", () => copyPending()),
    );
  }
  if (notice) controls.unshift(el("p", notice.error ? "note" : "note ok", icon(notice.error ? "shield" : "check"), notice.text));
  return controls;
}

function bridgeNote({ bridge }) {
  if (bridge) return el("p", "muted", "Ponte com o app ou o Claude Code: conectada.");
  return el("div", "bridge",
    el("p", "muted", "Ponte com o app ou o Claude Code: não instalada. É opcional: copiar e baixar funcionam sem ela."),
    button("Como conectar", "external", () => chrome.tabs.create({ url: HELP_URL }), "ghost"),
  );
}

function download(name, text, type) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type }));
  link.download = name;
  link.click();
}

async function copyPending() {
  const { text, label } = pending;
  try {
    await navigator.clipboard.writeText(text);
    pending = null;
    notice = { text: `${label} copiado.` };
  } catch {
    notice = { error: true, text: "Não consegui copiar. Use Baixar JSON ou tente de novo." };
  }
  await refresh();
}

const LABEL = { design: "design.md", journey: "Relatório da jornada" };

async function doExport(kind) {
  notice = null;
  pending = null;
  const reply = (await chrome.runtime.sendMessage({ type: "export", kind }).catch((e) => ({ error: String(e.message ?? e) }))) ?? { error: "A extensão não respondeu." };
  if (reply.error) notice = { error: true, text: reply.error };
  else if (kind === "json") {
    download(reply.export.filename, reply.export.text, "application/json");
    notice = { text: `Arquivo baixado: ${reply.export.filename}` };
  } else {
    pending = { label: LABEL[kind], text: reply.export.text };
    await copyPending();
    return;
  }
  await refresh();
}

async function refresh() {
  try {
    render((await chrome.runtime.sendMessage({ type: "state" })) ?? { error: "A extensão não respondeu." });
  } catch (e) {
    render({ error: String(e.message ?? e) });
  }
}

async function send(type) {
  notice = null;
  pending = null;
  try {
    render((await chrome.runtime.sendMessage({ type })) ?? { error: "A extensão não respondeu." });
  } catch (e) {
    render({ error: String(e.message ?? e) });
  }
}

send("state");
