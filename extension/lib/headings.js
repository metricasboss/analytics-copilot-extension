// innerText dos títulos, por backendDOMNodeId. "send" executa um comando CDP.
export async function readHeadingText(nodes, send, max = 60) {
  const text = new Map();
  const headings = nodes.filter((n) => !n.ignored && n.role?.value === "heading" && n.backendDOMNodeId).slice(0, max);
  for (const { backendDOMNodeId } of headings) {
    try {
      const { object } = await send("DOM.resolveNode", { backendNodeId: backendDOMNodeId });
      const { result } = await send("Runtime.callFunctionOn", {
        objectId: object.objectId,
        returnByValue: true,
        functionDeclaration: "function () { return this.innerText }", // fixa, do pacote
      });
      text.set(backendDOMNodeId, result.value);
    } catch {
      // título que sumiu no meio da leitura: fica o nome acessível
    }
  }
  return text;
}
