// The HTML of notes as Markdown. What Markdown lacks (underline, sub and superscript) stays as HTML tags

const MARKS: Record<string, [open: string, close: string]> = {
  strong: ["**", "**"],
  b: ["**", "**"],
  em: ["*", "*"],
  i: ["*", "*"],
  s: ["~~", "~~"],
  strike: ["~~", "~~"],
  u: ["<u>", "</u>"],
  sub: ["<sub>", "</sub>"],
  sup: ["<sup>", "</sup>"]
};
const BLOCKS = new Set("p div h1 h2 h3 h4 h5 h6 ul ol blockquote table hr".split(" "));

/** Convert note HTML; `saveImage` stores an embedded picture and returns the path to link it by */
export function htmlToMarkdown(html: string, saveImage: (src: string) => string = src => src): string {
  const template = document.createElement("template");
  template.innerHTML = html;
  // a generated note is plain text with line breaks
  if (!template.content.querySelector("*")) template.innerHTML = html.replace(/\r\n?|\n/g, "<br>");
  return new Converter(saveImage).blocks(template.content);
}

const escapeText = (text: string): string => text.replace(/[\\`*_[\]<$#]/g, "\\$&").replace(/([~=%])\1/g, "\\$1\\$1");

// a line of text that would read as a list or a quote
const escapeLine = (line: string): string =>
  line.replace(/^(\s*)([-+>])/, "$1\\$2").replace(/^(\s*\d+)([.)]\s)/, "$1\\$2");

const indent = (text: string, prefix: string): string => text.replace(/\n(?=.)/g, `\n${prefix}`);

const linkTarget = (url: string): string =>
  /[\s()<>]/.test(url) ? `<${url.replace(/[<>]/g, encodeURIComponent)}>` : url;

class Converter {
  constructor(private readonly saveImage: (src: string) => string) {}

  /** Blocks and the runs of text between them, a blank line apart */
  blocks(parent: ParentNode): string {
    const blocks: string[] = [];
    let run = "";
    const endRun = () => {
      const lines = run.split("\n").map(line => escapeLine(line.trim()));
      blocks.push(lines.join("  \n").trim()); // two spaces make a line break
      run = "";
    };
    for (const node of parent.childNodes) {
      if (node instanceof Element && BLOCKS.has(node.localName)) {
        endRun();
        blocks.push(this.block(node));
      } else run += this.inline(node);
    }
    endRun();
    return blocks.filter(Boolean).join("\n\n");
  }

  private block(element: Element): string {
    const tag = element.localName;
    if (tag === "hr") return "---";
    if (tag === "table") return this.table(element);
    if (tag === "ul" || tag === "ol") return this.list(element);
    if (tag === "blockquote") return this.blocks(element).replace(/^/gm, "> ");
    const content = this.blocks(element);
    return /^h\d$/.test(tag) && content ? `${"#".repeat(+tag[1])} ${content.replace(/\s*\n\s*/g, " ")}` : content;
  }

  private list(list: Element): string {
    const items: string[] = [];
    for (const child of list.children) {
      const marker = list.localName === "ol" ? `${items.length + 1}. ` : "- ";
      const content = this.blocks(child).replace(/\n\n(?=\s*(?:-|\d+\.) )/g, "\n"); // a nested list needs no gap
      items.push(marker + indent(content, " ".repeat(marker.length)));
    }
    return items.join("\n");
  }

  /** The first row is the header, a Markdown table must have one */
  private table(table: Element): string {
    const rows = Array.from(table.querySelectorAll("tr"), row =>
      Array.from(row.children, cell =>
        this.blocks(cell)
          .replaceAll("|", "\\|")
          .replace(/\s*\n+\s*/g, "<br>")
      )
    );
    if (!rows.length) return "";
    const toRow = (cells: string[]) => `| ${cells.join(" | ")} |`;
    return [toRow(rows[0]), toRow(rows[0].map(() => "---")), ...rows.slice(1).map(toRow)].join("\n");
  }

  private inline(node: Node): string {
    if (node instanceof Text) return escapeText(node.data.replace(/\s+/g, " "));
    if (!(node instanceof Element)) return "";
    const tag = node.localName;
    if (tag === "br") return "\n";
    if (tag === "code") return `\`${node.textContent}\``;
    if (tag === "img")
      return `![${node.getAttribute("alt") ?? ""}](${linkTarget(this.saveImage(node.getAttribute("src") ?? ""))})`;

    const content = Array.from(node.childNodes, child => this.inline(child)).join("");
    const href = node.getAttribute("href");
    if (tag === "a" && href) return `[${content}](${linkTarget(href)})`;
    const [, before, text, after] = /^(\s*)(.*?)(\s*)$/s.exec(content)!; // a mark must touch its text
    const mark = MARKS[tag];
    return mark && text ? before + mark[0] + text + mark[1] + after : content;
  }
}
