// Manual, fora do CI: roda os coletores num site real e mostra o tamanho de cada
// saída. Depende de terceiros, então o resultado varia de um dia para o outro.
// Uso: node test/live/site.mjs https://exemplo.com.br [pasta-de-saida]
// O que sai daqui é conteúdo de uma página web: dado não confiável. A pasta de
// saída não deve ficar dentro do repositório.
import fs from "node:fs";
import path from "node:path";
import { browserTest } from "../browser/harness.mjs";
import { summarizeAxTree } from "../../extension/lib/snapshot.js";
import { readHeadingText } from "../../extension/lib/headings.js";
import { collectDesign, formatDesign } from "../../extension/lib/design.js";
import { collectBrand, formatBrand, resolveBrand } from "../../extension/lib/brand.js";
import { collectStack, formatStack, globalNames, resolveStack } from "../../extension/lib/stack.js";
import { collectComponents, formatComponents } from "../../extension/lib/components.js";
import { collectImages, formatImages } from "../../extension/lib/images.js";
import { collectMenus, formatMenus } from "../../extension/lib/menus.js";
import { collectCopy, formatCopy } from "../../extension/lib/copy.js";
import { scrub } from "../../extension/lib/url.js";

const [url, out] = process.argv.slice(2);
if (!/^https?:\/\//.test(url ?? "")) {
  console.error("Uso: node test/live/site.mjs https://exemplo.com.br [pasta-de-saida]");
  process.exit(2);
}

browserTest(`site real: ${new URL(url).hostname}`, 1, async ({ cdp, ev, wait, check }) => {
  await cdp("Page.navigate", { url });
  await wait(10_000);
  const run = (collect, ...args) => ev(`(${collect})(${args.map((a) => JSON.stringify(a)).join(",")})`);
  const { nodes } = await cdp("Accessibility.getFullAXTree");
  const parts = {
    snapshot: summarizeAxTree(nodes, { pageUrl: url, headingText: await readHeadingText(nodes, cdp) }),
    design: formatDesign(scrub.design(await run(collectDesign))),
    marca: formatBrand(resolveBrand(scrub.brand(await run(collectBrand)))),
    stack: formatStack(resolveStack(scrub.stack(await run(collectStack, globalNames())))),
    componentes: formatComponents(await run(collectComponents)),
    imagens: formatImages(scrub.images(await run(collectImages))),
    menus: formatMenus(scrub.menus(await run(collectMenus))),
    copy: formatCopy(scrub.copy(await run(collectCopy))),
  };
  for (const [name, text] of Object.entries(parts)) console.log(`${name.padEnd(12)} ${text.length} caracteres`);
  if (out) {
    fs.mkdirSync(out, { recursive: true });
    for (const [name, text] of Object.entries(parts)) fs.writeFileSync(path.join(out, `${name}.md`), text);
  }
  check("todos os coletores responderam", Object.values(parts).every((text) => text.length > 0));
}, { network: true });
