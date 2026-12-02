// Coletores e jornada num Chrome de verdade. Só páginas locais com dados falsos.
import { browserTest } from "./harness.mjs";
import { summarizeAxTree } from "../../extension/lib/snapshot.js";
import { collectDesign, formatDesign } from "../../extension/lib/design.js";
import { readHeadingText } from "../../extension/lib/headings.js";

browserTest("design.md: cores, raios, botões e variáveis", 7, async ({ cdp, ev, wait, check }) => {
  const go = async url => { await cdp("Page.navigate", { url }); await wait(url.startsWith("data:") ? 1200 : 8000); };
  const design = async () => formatDesign(await ev(`(${collectDesign})()`));
  const days = Array.from({ length: 10 }, (_, i) => `<button>${i + 1}</button>`).join("");
  const slots = "<button>11:30</button><button>14h</button>";
  const html = `<!doctype html><style>:root{--tw-x:1;--zz-brand:lab(65% 47 52);--aa-unused:#123456;--long:${"abc ".repeat(40)}}
   button,a{padding:8px 16px;border:0}.p{border-radius:calc(infinity*1px);background:var(--zz-brand)}</style><body>
   <button class="p">Comprar\n<br>agora</button><button class="p">Assinar</button><div style="opacity:0"><button style="background:#00ff00">Fantasma</button></div>
   <div style="opacity:0;transition:opacity 1s"><button style="background:#aa00aa">Revelar</button></div><div style="position:fixed;opacity:0;transition:opacity 1s"><button style="background:#00aaaa">ModalFechado</button></div><div role="grid">${days}</div>${slots}<a href="#" style="background:#0000ff;display:block;height:200px"><h3>Card</h3></a>`;
  await go("data:text/html;charset=utf-8," + encodeURIComponent(html));
  const d = (await design()).replace(/^Fonte: .*$/m, "");
  check("raio de pílula sai como full", d.includes("- full (2)") && !/e\+\d+px/.test(d));
  check("rótulo em uma linha, com 2 exemplos", d.includes('Ex.: "Comprar agora", "Assinar"'));
  check("filho de pai invisível fora", !d.includes("Fantasma") && !d.includes("#00FF00"));
  check("bloco de rolagem entra; modal fechado não", d.includes("Revelar") && !d.includes("ModalFechado") && /Inclui \d+ elementos que ainda/.test(d));
  check("calendário e card fora dos botões", d.includes("(calendários e cards clicáveis): 13.") && !d.includes('"Card'));
  check("--tw-* fora, cor em uso primeiro e em hex", !d.includes("--tw-x") && /- --zz-brand: #[0-9A-F]{6} \(valor em uso\)/.test(d) && d.includes("--zz-brand"));
  check("valor longo cortado com aviso", /--long: .{80}…/.test(d));
});
