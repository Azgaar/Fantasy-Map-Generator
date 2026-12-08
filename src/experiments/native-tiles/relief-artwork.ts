export function symbolSvg(id: string, resolution: number) {
  const definitions = new Map<string, string>();
  const add = (id: string) => {
    if (definitions.has(id)) return;
    const symbol = document.querySelector(`#${CSS.escape(id)}`);
    if (!symbol) throw new Error(`Missing artwork ${id}`);
    definitions.set(id, symbol.outerHTML);
    for (const use of symbol.querySelectorAll("use")) {
      const href = use.getAttribute("href") ?? use.getAttribute("xlink:href");
      if (href?.startsWith("#")) add(href.slice(1));
    }
  };
  add(id);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${resolution}" height="${resolution}" viewBox="0 0 ${resolution} ${resolution}" stroke="${styles.relief.attrs.stroke ?? "none"}"><defs>${[...definitions.values()].join("")}</defs><use href="#${id}" width="${resolution}" height="${resolution}"/></svg>`;
}
