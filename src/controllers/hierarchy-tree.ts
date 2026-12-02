import type {
  BaseType,
  D3DragEvent,
  D3ZoomEvent,
  EnterElement,
  HierarchyNode,
  HierarchyPointNode,
  Selection,
  TreeLayout
} from "d3";
import { drag, mean, select, stratify, tree, zoom } from "d3";
import { Cultures } from "@/model/society/cultures-generator";
import { Religions } from "@/model/society/religions-generator";
import { Dialog } from "@/ui/dialog/dialog";
import { checkbox } from "@/ui/elements/checkbox";
import { tip } from "@/ui/tooltips";
import { sentences, t } from "@/utils/i18n";
import { abbreviate } from "@/utils/language-utils";
import { ensureEl, findEl } from "@/utils/node-utils";
import { minmax } from "@/utils/number-utils";
import { escapeHtml } from "@/utils/string-utils";

type HierarchyElement = {
  i: number;
  name: string;
  code?: string;
  color?: string;
  cells?: number;
  removed?: boolean;
  type?: string;
  origins?: (number | null)[] | null;
  ancestry?: string;
  shadow?: boolean;
};

// an element with its origins checked: the first is the parent, null for the root
type TreeElement = HierarchyElement & { origins: (number | null)[] };

// the tree layout assigns x and y to the stratified nodes in place
type TreeNode = HierarchyPointNode<TreeElement>;
type TreeLink = { source: TreeNode; target: TreeNode };

type OpenProps = {
  type: string;
  data: HierarchyElement[];
  onNodeEnter: (d: TreeNode) => void;
  onNodeLeave: (d: TreeNode) => void;
  // methods, so an editor can take its own element type: the tree passes back copies of the elements it got
  getDescription(dataElement: HierarchyElement): string;
  getShape(dataElement: HierarchyElement): string | undefined;
};

const MARGINS = { top: 10, right: 10, bottom: -5, left: 10 };

const handleZoom = (event: D3ZoomEvent<SVGSVGElement, unknown>) =>
  viewbox.attr("transform", event.transform.toString());
const zoomBehavior = zoom<SVGSVGElement, unknown>().scaleExtent([0.2, 1.5]).on("zoom", handleZoom);

// store old root for transitions
let oldRoot: TreeNode | null = null;

// the tree's svg elements, built on open
type Group = Selection<BaseType, unknown, HTMLElement, unknown>;
let svg: Selection<SVGSVGElement, unknown, HTMLElement, unknown>;
let viewbox: Group;
let primaryLinks: Group;
let secondaryLinks: Group;
let nodes: Group;
let dragLine: Group;

function build(): void {
  appendStyleSheet();
  insertHtml();
  svg = select<SVGSVGElement, unknown>("#hierarchyTree > svg").call(zoomBehavior);
  viewbox = svg.select("g#hierarchyTree_viewbox");
  primaryLinks = viewbox.select("g#hierarchyTree_linksPrimary");
  secondaryLinks = viewbox.select("g#hierarchyTree_linksSecondary");
  nodes = viewbox.select("g#hierarchyTree_nodes");
  dragLine = viewbox.select("path#hierarchyTree_dragLine");
}

// properties
let dataElements: HierarchyElement[]; // {i, name, type, origins}[], e.g. path.religions
let model: typeof Cultures | typeof Religions; // owns the origin and code edits
let validElements: TreeElement[]; // not-removed dataElements
let onNodeEnter: (d: TreeNode) => void;
let onNodeLeave: (d: TreeNode) => void;
let getDescription: (dataElement: HierarchyElement) => string;
let getShape: (dataElement: HierarchyElement) => string | undefined;

function open(props: OpenProps): void {
  Dialog.closeAll("#hierarchyTree, .stable");

  dataElements = props.data;
  model = props.type === "cultures" ? Cultures : Religions;
  validElements = cleanupOrigins(dataElements);
  if (validElements.filter(d => !d.shadow).length < 3) {
    tip(
      props.type === "cultures"
        ? t("Not enough cultures to show hierarchy")
        : t("Not enough religions to show hierarchy"),
      false,
      "error"
    );
    clearTreeState();
    return;
  }

  onNodeEnter = props.onNodeEnter;
  onNodeLeave = props.onNodeLeave;
  getDescription = props.getDescription;
  getShape = props.getShape;

  const root = getRoot();
  if (!root) {
    clearTreeState();
    return;
  }

  const treeWidth = root.leaves().length * 50;
  const treeHeight = root.height * 50;

  const w = treeWidth - MARGINS.left - MARGINS.right;
  const h = treeHeight + 30 - MARGINS.top - MARGINS.bottom;
  const treeLayout = tree<TreeElement>().size([w, h]);

  const width = minmax(treeWidth, 300, innerWidth * 0.75);
  const height = minmax(treeHeight, 200, innerHeight * 0.75);

  build();
  zoomBehavior.extent([
    [0, 0],
    [width, height]
  ]);
  svg.attr("viewBox", `0, 0, ${width}, ${height}`);

  Dialog.open("hierarchyTree", {
    resizable: true,
    title: props.type === "cultures" ? t("Cultures tree") : t("Religions tree"),
    position: { my: "left center", at: "left+10 center", of: "svg" },
    width,
    onClose: closeTree
  });

  renderTree(root, treeLayout);
}

function closeTree(): void {
  Dialog.destroy("hierarchyTree_originSelector");
  Dialog.destroy("hierarchyTree");
  findEl("hierarchyTreeStyle")?.remove();
  clearTreeState();
}

/** Release the last-viewed entities, callbacks and detached svg selections when the tree closes */
function clearTreeState(): void {
  oldRoot = null;
  svg = null!;
  viewbox = null!;
  primaryLinks = null!;
  secondaryLinks = null!;
  nodes = null!;
  dragLine = null!;
  model = null!;
  dataElements = null!;
  validElements = null!;
  onNodeEnter = null!;
  onNodeLeave = null!;
  getDescription = null!;
  getShape = null!;
}

function appendStyleSheet(): void {
  if (findEl("hierarchyTreeStyle")) return;
  const style = document.createElement("style");
  style.id = "hierarchyTreeStyle";
  style.textContent = /* css */ `
    #hierarchyTree_selectedOrigins > button {
      margin: 0 2px;
    }

    #hierarchyTree {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }

    #hierarchyTree > svg {
      height: 100%;
    }

    .hierarchyTree_selectedOrigins {
      margin-right: 15px;
    }

    .hierarchyTree_selectedOrigin {
      border: 1px solid #aaa;
      background: none;
      padding: 1px 4px;
    }

    .hierarchyTree_selectedOrigin:hover {
      border: 1px solid #333;
    }

    .hierarchyTree_selectedOrigin::after {
      content: "✕";
      margin-left: 8px;
      color: #999;
    }

    .hierarchyTree_selectedOrigin:hover:after {
      color: #333;
    }

    #hierarchyTree_originSelector {
      display: none;
    }

    #hierarchyTree_originSelector > form > div {
      padding: 0.3em;
      margin: 1px 0;
      border-radius: 1em;
    }

    #hierarchyTree_originSelector > form > div:hover {
      background-color: #ddd;
    }

    #hierarchyTree_originSelector > form > div[checked] {
      background-color: #c6d6d6;
    }

    #hierarchyTree_nodes > g > text {
      pointer-events: none;
      stroke: none;
      font-size: 11px;
    }

    #hierarchyTree_nodes > g.selected {
      stroke: #c13119;
      stroke-width: 1;
      cursor: move;
    }

    #hierarchyTree_dragLine {
      marker-end: url(#end-arrow);
      stroke: #333333;
      stroke-dasharray: 5;
      stroke-dashoffset: 1000;
      animation: hierarchyTreeDash 80s linear backwards;
    }

    @keyframes hierarchyTreeDash {
      to {
        stroke-dashoffset: 0;
      }
    }
  `;

  document.head.appendChild(style);
}

function insertHtml(): void {
  Dialog.destroy("hierarchyTree");
  const html = /* html */ `<div id="hierarchyTree" class="dialog" style="overflow: hidden;">
    <svg>
      <g id="hierarchyTree_viewbox" style="text-anchor: middle; dominant-baseline: central">
        <g transform="translate(10, -45)">
          <g id="hierarchyTree_links" fill="none" stroke="#aaa">
            <g id="hierarchyTree_linksPrimary"></g>
            <g id="hierarchyTree_linksSecondary" stroke-dasharray="1"></g>
          </g>
          <g id="hierarchyTree_nodes"></g>
          <path id="hierarchyTree_dragLine" path='' />
        </g>
      </g>
    </svg>

    <div id="hierarchyTree_details" style="text-align: center; font-family: var(--sans-serif); font-style: italic; font-size: 12px">
      <div id='hierarchyTree_infoLine' style="display: block">&#8205;</div>
      <div id='hierarchyTree_selected' style="display: none">
        <span><span id='hierarchyTree_selectedName'></span>. </span>
        <span data-name="Type short name (abbreviation)">${t("Abbreviation")}: <input id='hierarchyTree_selectedCode' type='text' maxlength='3' size='3' /></span>
        <span>${t("Origins")}: <span id='hierarchyTree_selectedOrigins'></span></span>
        <button data-tip='Edit this node's origins' class="hierarchyTree_selectedButton" id='hierarchyTree_selectedSelectButton'>Edit</button>
        <button data-tip='Unselect this node' class="hierarchyTree_selectedButton" id='hierarchyTree_selectedCloseButton'>Unselect</button>
      </div>
    </div>
    <div id="hierarchyTree_originSelector"></div>
  </div>`;

  ensureEl("dialogs").insertAdjacentHTML("beforeend", html);
}

export function cleanupOrigins(elements: HierarchyElement[]): TreeElement[] {
  const existingElements = elements.filter(d => !d.removed).map(d => ({ ...d, origins: [...(d.origins || [])] }));

  for (const d of existingElements) {
    if (d.i === 0)
      d.origins = [null]; // root element
    else if (!d.origins.length) d.origins = [0];
    else if (!existingElements.find(el => d.origins[0] === el.i)) d.origins = [0];
    // secondary origins may point at removed elements in older maps
    d.origins = d.origins.filter((origin, index) => !index || existingElements.some(el => el.i && el.i === origin));
  }

  // Inject ancestry shadow nodes for cultures
  const ancestryMap = new Map<string, TreeElement[]>();
  for (const el of existingElements) {
    if (!el.i) continue;
    const ancestry = typeof el.ancestry === "string" ? el.ancestry.trim() : "";
    if (!ancestry) continue;
    if (!ancestryMap.has(ancestry)) ancestryMap.set(ancestry, []);
    ancestryMap.get(ancestry)!.push(el);
  }

  if (ancestryMap.size > 0) {
    let nextShadowId = -1;
    const shadowNodes: TreeElement[] = [];

    for (const [ancestry, cultures] of ancestryMap.entries()) {
      const rootCultures = cultures.filter(c => c.origins[0] === 0);
      if (!rootCultures.length) continue;

      const shadowId = nextShadowId--;
      const usedCodes = [
        ...existingElements.map(e => e.code).filter(Boolean),
        ...shadowNodes.map(s => s.code).filter(Boolean)
      ] as string[];

      const shadowNode: TreeElement = {
        i: shadowId,
        name: ancestry,
        code: abbreviate(ancestry, usedCodes),
        color: "#ffffff",
        type: "Generic",
        origins: [0],
        shadow: true,
        ancestry
      };
      shadowNodes.push(shadowNode);

      for (const culture of rootCultures) {
        culture.origins[0] = shadowId;
      }
    }

    existingElements.push(...shadowNodes);
  }

  return existingElements;
}

/** Set origins, showing why they are refused, such as a loop through a secondary origin */
function setOrigins(id: number, origins: number[]): boolean {
  try {
    const realOrigins = origins.map(o => Math.max(o, 0));
    const unique = [...new Set(realOrigins)];
    const sanitized = unique.length > 1 ? unique.filter(Boolean) : unique;
    model.setOrigins(id, sanitized.length ? sanitized : [0]);
    return true;
  } catch (error) {
    tip(error instanceof Error ? error.message : String(error), false, "error", 4000);
    return false;
  }
}

function getRoot(): TreeNode | null {
  try {
    const root = stratify<TreeElement>()
      .id(d => String(d.i))
      .parentId(d => (d.origins[0] == null ? null : String(d.origins[0])))(validElements) as TreeNode;

    oldRoot = root;
    return root;
  } catch (error) {
    tip(sentences(t("Hierarchy data issue"), escapeHtml(String(error))), false, "error", 6000);
    return oldRoot;
  }
}

function getLinkKey(d: TreeLink): string {
  return `${d.source.id}-${d.target.id}`;
}

function getNodeKey(d: TreeNode): string {
  return d.id ?? "";
}

function getLinkPath(d: TreeLink): string {
  const {
    source: { x: sx, y: sy },
    target: { x: tx, y: ty }
  } = d;
  return `M${sx},${sy} C${sx},${(sy * 3 + ty) / 4} ${tx},${(sy * 2 + ty) / 3} ${tx},${ty}`;
}

function getSecondaryLinks(root: TreeNode): TreeLink[] {
  const nodes = root.descendants();
  const links: TreeLink[] = [];

  for (const node of nodes) {
    const origins = node.data.origins;

    for (let i = 1; i < origins.length; i++) {
      const source = nodes.find(n => n.data.i === origins[i]);
      if (source) links.push({ source, target: node });
    }
  }

  return links;
}

const shapesMap: Record<string, string> = {
  undefined: "M5,0A5,5,0,1,1,-5,0A5,5,0,1,1,5,0", // small circle
  circle: "M11.3,0A11.3,11.3,0,1,1,-11.3,0A11.3,11.3,0,1,1,11.3,0",
  square: "M-11,-11h22v22h-22Z",
  hexagon: "M-6.5,-11.26l13,0l6.5,11.26l-6.5,11.26l-13,0l-6.5,-11.26Z",
  diamond: "M0,-14L14,0L0,14L-14,0Z",
  concave: "M-11,-11l11,2l11,-2l-2,11l2,11l-11,-2l-11,2l2,-11Z",
  octagon: "M-4.97,-12.01 l9.95,0 l7.04,7.04 l0,9.95 l-7.04,7.04 l-9.95,0 l-7.04,-7.04 l0,-9.95Z",
  pentagon: "M0,-14l14,11l-6,14h-16l-6,-14Z"
};

const getSortIndex = (node: HierarchyNode<TreeElement>): number => {
  const descendants = node.descendants();
  const secondaryOrigins = descendants.flatMap(({ data }) => data.origins.slice(1));

  if (secondaryOrigins.length > 0) return mean(secondaryOrigins) ?? 0;
  if (node.data.shadow) {
    const realDescendants = descendants.filter(n => !n.data.shadow && n.data.i > 0);
    if (realDescendants.length) return Math.min(...realDescendants.map(n => n.data.i));
  }
  return node.data.i;
};

function renderTree(root: TreeNode, treeLayout: TreeLayout<TreeElement>): void {
  treeLayout(root.sort((a, b) => getSortIndex(a) - getSortIndex(b)));

  primaryLinks
    .selectAll<SVGPathElement, TreeLink>("path")
    .data(root.links(), getLinkKey)
    .join("path")
    .attr("d", getLinkPath);
  secondaryLinks
    .selectAll<SVGPathElement, TreeLink>("path")
    .data(getSecondaryLinks(root), getLinkKey)
    .join("path")
    .attr("d", getLinkPath);

  const node = nodes
    .selectAll<SVGGElement, TreeNode>("g")
    .data(root.descendants(), getNodeKey)
    .join("g")
    .attr("data-id", d => d.data.i)
    .attr("stroke", "#333")
    .attr("transform", d => `translate(${d.x}, ${d.y})`)
    .on("mouseenter", handleNoteEnter)
    .on("mouseleave", handleNodeExit)
    .on("click", (_event, d) => selectElement(d))
    .call(drag<SVGGElement, TreeNode>().on("start", dragToReorigin));

  node
    .selectAll("path")
    .data(d => [d])
    .join("path")
    .attr("d", d => shapesMap[getShape(d.data) ?? "undefined"])
    .attr("fill", d => d.data.color || "#ffffff")
    .attr("stroke-dasharray", d => (d.data.cells ? "none" : "1"));

  node
    .selectAll("text")
    .data(d => [d])
    .join("text")
    .text(d => d.data.code || "");
}

function mapCoords(newRoot: TreeNode, prevRoot: TreeNode): void {
  newRoot.x = prevRoot.x;
  newRoot.y = prevRoot.y;

  for (const node of newRoot.descendants()) {
    const prevNode = prevRoot.descendants().find(n => n.data.i === node.data.i);
    if (prevNode) {
      node.x = prevNode.x;
      node.y = prevNode.y;
    }
  }
}

function updateTree(): void {
  const prevRoot = oldRoot;
  validElements = cleanupOrigins(dataElements);
  const root = getRoot();
  if (!root) return;
  if (prevRoot) mapCoords(root, prevRoot);

  const linksUpdateDuration = 50;
  const moveDuration = 1000;

  // old layout: update links at old nodes positions
  type LinkPaths = Selection<SVGPathElement, TreeLink, BaseType, unknown>;
  const linkEnter = (enter: Selection<EnterElement, TreeLink, BaseType, unknown>) =>
    enter
      .append("path")
      .attr("d", getLinkPath)
      .attr("opacity", 0)
      .call(entered => entered.transition().duration(linksUpdateDuration).attr("opacity", 1));

  const linkUpdate = (update: LinkPaths) =>
    update.call(updated => updated.transition().duration(linksUpdateDuration).attr("d", getLinkPath));

  const linkExit = (exit: LinkPaths) =>
    exit.call(exited => exited.transition().duration(linksUpdateDuration).attr("opacity", 0).remove());

  const linkPaths = (group: typeof primaryLinks) => group.selectAll<SVGPathElement, TreeLink>("path");
  linkPaths(primaryLinks).data(root.links(), getLinkKey).join(linkEnter, linkUpdate, linkExit);
  linkPaths(secondaryLinks).data(getSecondaryLinks(root), getLinkKey).join(linkEnter, linkUpdate, linkExit);

  // new layout: move nodes with links to new positions
  const treeWidth = root.leaves().length * 50;
  const treeHeight = root.height * 50;

  const w = treeWidth - MARGINS.left - MARGINS.right;
  const h = treeHeight + 30 - MARGINS.top - MARGINS.bottom;

  const treeLayout = tree<TreeElement>().size([w, h]);
  treeLayout(root.sort((a, b) => getSortIndex(a) - getSortIndex(b)));

  primaryLinks
    .selectAll<SVGPathElement, TreeLink>("path")
    .data(root.links(), getLinkKey)
    .transition()
    .duration(moveDuration)
    .delay(linksUpdateDuration)
    .attr("d", getLinkPath);

  secondaryLinks
    .selectAll<SVGPathElement, TreeLink>("path")
    .data(getSecondaryLinks(root), getLinkKey)
    .transition()
    .duration(moveDuration)
    .delay(linksUpdateDuration)
    .attr("d", getLinkPath);

  nodes
    .selectAll<SVGGElement, TreeNode>("g")
    .data(root.descendants(), getNodeKey)
    .transition()
    .delay(linksUpdateDuration)
    .duration(moveDuration)
    .attr("transform", d => `translate(${d.x},${d.y})`);
}

function selectElement(d: TreeNode): void {
  const dataElement = d.data;
  if (!dataElement.i || dataElement.shadow) {
    nodes.selectAll("g").style("outline", "none");
    ensureEl("hierarchyTree_selected").style.display = "none";
    ensureEl("hierarchyTree_infoLine").style.display = "block";
    return;
  }

  const node = nodes.select(`g[data-id="${d.id}"]`);
  nodes.selectAll("g").style("outline", "none");
  node.style("outline", "1px solid #c13119");

  ensureEl("hierarchyTree_selected").style.display = "block";
  ensureEl("hierarchyTree_infoLine").style.display = "none";

  ensureEl("hierarchyTree_selectedName").textContent = dataElement.name;
  ensureEl<HTMLInputElement>("hierarchyTree_selectedCode").value = dataElement.code || "";

  ensureEl<HTMLInputElement>("hierarchyTree_selectedCode").onchange = function () {
    const input = this as HTMLInputElement;
    if (input.value.length > 3) return tip(t("Abbreviation must be 3 characters or less"), false, "error", 3000);
    if (!input.value.length) return tip(t("Abbreviation cannot be empty"), false, "error", 3000);

    model.setCode(dataElement.i, input.value);
    node.select("text").text(dataElement.code || "");
  };

  const createOriginButtons = () => {
    ensureEl("hierarchyTree_selectedOrigins").innerHTML = dataElement.origins
      .filter(origin => origin && origin > 0)
      .map((origin, index) => {
        const { name, code } = validElements.find(r => r.i === origin) || ({} as Partial<HierarchyElement>);
        const tipText = index
          ? sentences(t("Secondary origin: {{name}}", { name }), t("Click to remove link to that origin"))
          : sentences(t("Primary origin: {{name}}", { name }), t("Click to remove link to that origin"));
        return `<button data-id="${origin}" class="hierarchyTree_selectedButton hierarchyTree_selectedOrigin" data-tip="${tipText}">${code ?? name ?? origin}</button>`;
      })
      .join("");

    ensureEl("hierarchyTree_selectedOrigins").onclick = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (target.tagName !== "BUTTON") return;
      const origin = Number(target.dataset.id);
      const filtered = dataElement.origins.filter(elementOrigin => elementOrigin !== origin) as number[];
      if (!setOrigins(dataElement.i, filtered.length ? filtered : [0])) return;
      target.remove();
      updateTree();
    };
  };

  createOriginButtons();

  ensureEl("hierarchyTree_selectedSelectButton").onclick = () => {
    const origins = dataElement.origins;

    const descendants = d.descendants().map(d => d.data.i);
    const selectableElements = validElements.filter(({ i, shadow }) => !descendants.includes(i) && !shadow);

    const selectableElementsHtml = selectableElements.map(({ i, name, code, color }) => {
      const isPrimary = origins[0] === i || (i === 0 && (origins[0] == null || origins[0] <= 0)) ? "checked" : "";
      const isChecked = origins.includes(i) ? "checked" : "";

      if (i === 0) {
        return /*html*/ `
        <div ${isChecked}>
          <input data-tip="${t("Set as primary origin")}" type="radio" name="primary" value="${i}" ${isPrimary} />
          ${t("Top level")}
        </div>
      `;
      }

      return /*html*/ `
        <div ${isChecked}>
          <input data-tip="${t("Set as primary origin")}" type="radio" name="primary" value="${i}" ${isPrimary} />
          ${checkbox(
            `selectElementOrigin${i}`,
            ` <fill-box fill="${color}" size=".8em" disabled></fill-box> ${code}: ${name}`,
            `data-id="${i}" ${isChecked}`,
            `data-tip="${t("Check to set as a secondary origin")}"`
          )}
        </div>
      `;
    });

    ensureEl("hierarchyTree_originSelector").innerHTML = /*html*/ `
      <form style="max-height: 35vh">
        ${selectableElementsHtml.join("")}
      </form>
    `;

    Dialog.open("hierarchyTree_originSelector", {
      title: t("Select origins"),
      position: { my: "center", at: "center", of: "svg" },
      buttons: [
        {
          label: t("Select"),
          onClick: () => {
            Dialog.close("hierarchyTree_originSelector");
            const $selector = ensureEl("hierarchyTree_originSelector");
            const selectedRadio = $selector.querySelector<HTMLInputElement>("input[type='radio']:checked");
            const selectedCheckboxes = $selector.querySelectorAll<HTMLInputElement>("input[type='checkbox']:checked");

            const primary = selectedRadio ? Number(selectedRadio.value) : 0;
            const secondary = Array.from(selectedCheckboxes)
              .map(input => Number(input.dataset.id))
              .filter(origin => origin !== primary);

            if (!setOrigins(dataElement.i, [primary, ...secondary])) return;

            updateTree();
            createOriginButtons();
          }
        },
        {
          label: t("Cancel"),
          onClick: () => {
            Dialog.close("hierarchyTree_originSelector");
          }
        }
      ]
    });
  };

  ensureEl("hierarchyTree_selectedCloseButton").onclick = () => {
    node.style("outline", "none");
    ensureEl("hierarchyTree_selected").style.display = "none";
    ensureEl("hierarchyTree_infoLine").style.display = "block";
  };
}

function handleNoteEnter(this: SVGGElement, _event: MouseEvent, d: TreeNode): void {
  if (d.depth === 0) return;

  this.classList.add("selected");
  onNodeEnter(d);

  ensureEl("hierarchyTree_infoLine").textContent = getDescription(d.data);
  if (d.data.shadow) {
    tip(t("Ancestry"));
  } else {
    tip(t("Drag to other node to add parent, click to edit"));
  }
}

function handleNodeExit(this: SVGGElement, _event: MouseEvent, d: TreeNode): void {
  this.classList.remove("selected");
  onNodeLeave(d);

  ensureEl("hierarchyTree_infoLine").innerHTML = "&#8205;";
  tip("");
}

function dragToReorigin(event: D3DragEvent<SVGGElement, TreeNode, TreeNode>, from: TreeNode): void {
  if (!from.data.i || from.data.shadow) return;

  dragLine.attr("d", `M${from.x},${from.y}L${from.x},${from.y}`);

  event.on("drag", (dragEvent: D3DragEvent<SVGGElement, unknown, unknown>) => {
    dragLine.attr("d", `M${from.x},${from.y}L${dragEvent.x},${dragEvent.y}`);
  });

  event.on("end", () => {
    dragLine.attr("d", "");
    const selected = nodes.select("g.selected");
    if (!selected.size()) return;

    const elementId = from.data.i;
    const selectedData = (selected.datum() as TreeNode | undefined)?.data;
    if (!selectedData) return;

    const isShadowTarget = Boolean(selectedData.shadow);
    const newOrigin = isShadowTarget ? 0 : selectedData.i;
    if (elementId === newOrigin) return; // dragged to itself
    if (from.data.origins.includes(selectedData.i)) return; // already a child of the selected node
    if (from.descendants().some(node => node.data.i === selectedData.i)) return; // cannot be a child of its own child

    const element = dataElements.find(({ i }) => i === elementId);
    if (!element) return;

    if (isShadowTarget || newOrigin === 0) {
      if (!setOrigins(elementId, [0])) return;
    } else {
      const origins = (element.origins?.[0] === 0 ? [] : (element.origins ?? [])) as number[];
      if (!setOrigins(elementId, [...origins, newOrigin])) return;
    }

    selectElement(from);
    updateTree();
  });
}

export const HierarchyTree = { open };
