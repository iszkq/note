import katex from "katex";

// Match the editor's math engine, but generate only native MathML and
// disable trusted commands, links, image loads and unbounded macros.
export function renderShareMath(source: string, element: HTMLElement) {
  try {
    katex.render(source, element, {
      displayMode: true,
      output: "mathml",
      trust: false,
      maxExpand: 500,
      maxSize: 20,
    });
  } catch {
    element.textContent = "公式无法解析：" + source;
  }
}
