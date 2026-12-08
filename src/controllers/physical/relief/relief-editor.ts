import { type D3DragEvent, drag, quadtree, range, select } from "d3";
import { Controllers } from "@/controllers";
import { RELIEF_SET_LABELS } from "@/data/style-choices";
import { Pack } from "@/model/graph/pack-generator";
import { Icons } from "@/model/icons";
import type {
  ReliefIcon,
  ReliefIconRef,
  ReliefIconType,
  ReliefSet,
  ReliefType
} from "@/model/physical/relief-generator";
import { Relief } from "@/model/physical/relief-generator";
import { getReliefIcon, redrawRelief } from "@/renderers/draw-relief-icons";
import { Layers } from "@/renderers/layers";
import { moveCircle, removeCircle } from "@/renderers/overlays/brush-circle";
import { Dialog } from "@/ui/dialog/dialog";
import { applyDefaultViewboxEvents } from "@/ui/map/viewbox-events";
import { clearMainTip, showMainTip, tip } from "@/ui/tooltips";
import { createBrushStroke } from "@/utils/brush-utils";
import { t } from "@/utils/i18n";
import { ensureEl, getPointer } from "@/utils/node-utils";
import { rn } from "@/utils/number-utils";
import { findAllInQuadtree } from "@/utils/quadtree";
import { fitReliefArt, reliefArtHtml } from "./relief-previews";

let selectedIcon: ReliefIcon | null = null;
interface ReliefEditingSession {
  onModeChange: (individual: boolean) => void;
  onClose: () => void;
}
let editingSession: ReliefEditingSession | undefined;

let previewRequest = 0;
const setsHtml = (): string =>
  `<option value="">${t("Default (style)")}</option>` +
  Relief.sets.map(set => `<option value="${set}">${RELIEF_SET_LABELS[set]}</option>`).join("");

const setIconsHtml = (set: ReliefSet): string =>
  (Relief.types as readonly ReliefType[])
    .flatMap(({ type, label, variants }) =>
      range(1, variants + 1).map(variant => {
        const id = Relief.symbolId({ type, variant }, set);
        return reliefArtHtml(
          id,
          ` data-type="${type}" data-variant="${variant}" data-symbol="${id}" data-tip="${t("Select {{icon}}", { icon: label })}"`
        );
      })
    )
    .join("");

/** the set the tiles show: the chosen one, else the style's */
const previewSet = (): ReliefSet =>
  (ensureEl<HTMLSelectElement>("reliefEditorSet").value || styles.relief.options.set) as ReliefSet;

function pickedRef(element: SVGElement): ReliefIconRef | null {
  const type = element.dataset.type as ReliefIconType | undefined;
  if (!type) return null;
  const set = ensureEl<HTMLSelectElement>("reliefEditorSet").value as ReliefSet | "";
  return Relief.ref(type, Number(element.dataset.variant) || 1, set || undefined);
}

function matchesTypeTile(icon: ReliefIcon, symbol: string | undefined): boolean {
  return !symbol || ("type" in icon && Relief.symbolId(icon, styles.relief.options.set) === symbol);
}

function open(element: SVGElement): void {
  openIcon(getIconData(element), editingSession);
}

function openIcon(icon: ReliefIcon | null, session?: ReliefEditingSession): void {
  if (options.app.mode) return;
  if (icon && !pack.relief.includes(icon)) return;
  Dialog.closeAll(".stable");
  Layers.show("relief");

  editingSession = session;
  selectedIcon = icon;
  select(Layers.get("relief").getEl())
    .call(drag<SVGGElement, unknown>().on("start", dragReliefIcon))
    .classed("draggable", true);

  renderDialog();
  restoreEditMode();
  ensureEl<HTMLSelectElement>("reliefEditorSet").value =
    (selectedIcon && "set" in selectedIcon && selectedIcon.set) || "";
  void loadPreviews();
  updateReliefSizeInput();

  Dialog.open("reliefEditor", {
    title: t("Edit Relief Icons"),
    width: "27em",
    position: { my: "left top", at: "left+10 top+10", of: "#map" },
    onClose: closeReliefEditor
  });
}

function renderDialog(): void {
  Dialog.destroy("reliefEditor");
  const SLIDER_LABELS: Record<string, string> = {
    Size: `${t("Size")}:`,
    Radius: `${t("Radius")}:`,
    Spacing: `${t("Spacing")}:`
  };
  const slider = (
    name: string,
    tipText: string,
    min: number,
    max: number,
    value: number,
    hidden = false
  ) => /* html */ `
    <div id="relief${name}Div" class="reliefRow" data-tip="${tipText}"${hidden ? " hidden" : ""}>
      <div class="reliefEditorLabel">${SLIDER_LABELS[name]}</div>
      <input id="relief${name}" type="range" min="${min}" max="${max}" value="${value}" />
      <input id="relief${name}Number" type="number" min="${min}" value="${value}" />
    </div>`;
  const html = /* html */ `<div id="reliefEditor" class="dialog">
    <style>
      #reliefEditor { display: flex; flex-direction: column; gap: 4px; }
      #reliefEditor > div { width: auto; }
      #reliefEditor [hidden] { display: none !important; }
      #reliefEditor .reliefRow { display: flex; align-items: center; gap: 4px; }
      #reliefEditor .reliefEditorLabel { flex: none; width: 4em; font-style: italic; }
      #reliefEditor .reliefRow input[type="range"] { flex: 1; min-width: 0; }
      #reliefEditor .reliefRow input[type="number"] { flex: none; width: 4em; }
      #reliefEditor .reliefSet { display: flex; align-items: center; gap: 4px; margin-left: auto; min-width: 0; }
      #reliefEditor .reliefSet .reliefEditorLabel { width: auto; }
      #reliefEditorSet { min-width: 0; }
      #reliefIconsDiv { display: grid; grid-template-columns: repeat(auto-fill, minmax(36px, 1fr)); gap: 3px; }
      #reliefSetIcons { display: contents; }
      #reliefIconsSeletionAny { text-anchor: middle; dominant-baseline: central; font-size: 12px; }
      #reliefBottom { margin: 6px 0 0 6px; }
      #reliefIconsDiv svg {
        box-sizing: border-box;
        width: 100%;
        height: auto;
        aspect-ratio: 1;
        padding: 3px;
        background-color: #e7e6e4;
        border: 1px solid #a9a9a9;
        border-radius: 2px;
        cursor: pointer;
      }
      #reliefIconsDiv svg:hover { border-color: #5c5c5c; background-color: #eef6fb; }
      #reliefIconsDiv svg.pressed { border-color: #b3352c; background-color: #f2f2f2; }
    </style>
    <div id="reliefTools" class="reliefRow">
      <div class="reliefEditorLabel">${t("Mode")}:</div>
      <button id="reliefIndividual" data-tip="${t("Edit individual selected icon")}" class="icon-info pressed"></button>
      <button id="reliefBulkAdd" data-tip="${t("Place icons in a bulk")}" class="icon-brush"></button>
      <button id="reliefBulkRemove" data-tip="${t("Remove icons in a bulk")}" class="icon-eraser"></button>
      <label class="reliefSet" data-tip="${t("Relief set the icons are drawn in: the style's, or one pinned for the icon")}">
        <span class="reliefEditorLabel">${t("Set")}:</span>
        <select id="reliefEditorSet">${setsHtml()}</select>
      </label>
    </div>
    ${slider("Size", t("Set icon size for individual icon or for bulk placement"), 2, 50, 5)}
    ${slider("Radius", t("Set brush radius for icons placement on deletion"), 1, 100, 15, true)}
    ${slider("Spacing", t("Set spacing between relief icons"), 2, 20, 5, true)}
    <div id="reliefIconsDiv" data-tip="${t("Select icon")}">
      <div id="reliefSetIcons"></div>
      <svg id="reliefIconsSeletionAny" hidden viewBox="0 0 40 40" data-tip="${t("Select any type of icons")}"><text x="20" y="20">${t("Any")}</text></svg>
    </div>
    <div id="reliefBottom">
      <button id="reliefEditStyle" data-tip="${t("Edit style in Style Editor")}" class="icon-adjust"></button>
      <button id="reliefEditRules" data-tip="${t("Edit the relief rules: hills, mountains and other relief placed by elevation")}" class="icon-mountain"></button>
      <button id="reliefPickIcon" data-tip="${t("Select own your own relief icon")}" class="icon-plus"></button>
      <button id="reliefCopy" data-tip="${t("Copy selected relief icon")}" class="icon-clone"></button>
      <button id="reliefMoveFront" data-tip="${t("Move selected relief icon to front")}" class="icon-level-up"></button>
      <button id="reliefMoveBack" data-tip="${t("Move selected relief icon back")}" class="icon-level-down"></button>
      <button
        id="reliefRemove"
        data-tip="${t("Remove selected relief icon or icon type")}"
        data-shortcut="Delete"
        class="icon-trash fastDelete"
      ></button>
    </div>
  </div>`;

  ensureEl("dialogs").insertAdjacentHTML("beforeend", html);
  for (const range of document.querySelectorAll<HTMLInputElement>("#reliefEditor .reliefRow input[type=range]")) {
    const number = ensureEl<HTMLInputElement>(`${range.id}Number`);
    range.addEventListener("input", () => (number.value = range.value));
    number.addEventListener("input", () => (range.value = number.value));
  }

  ensureEl("reliefIndividual").addEventListener("click", enterIndividualMode);
  ensureEl("reliefBulkAdd").addEventListener("click", enterBulkAddMode);
  ensureEl("reliefBulkRemove").addEventListener("click", enterBulkRemoveMode);

  ensureEl("reliefSize").addEventListener("input", changeIconSize);
  ensureEl("reliefSizeNumber").addEventListener("input", changeIconSize);
  ensureEl("reliefEditorSet").addEventListener("change", changeIconsSet);
  ensureEl("reliefIconsDiv").addEventListener("click", event => {
    const icon = (event.target as Element).closest<SVGElement>("svg");
    if (icon) changeIcon.call(icon);
  });

  ensureEl("reliefEditStyle").addEventListener("click", () => void Controllers.StyleEditor.open("relief"));
  ensureEl("reliefEditRules").addEventListener("click", () => void Controllers.ReliefRulesEditor.open());
  ensureEl("reliefPickIcon").addEventListener("click", pickAnyIcon);
  ensureEl("reliefCopy").addEventListener("click", copyIcon);
  ensureEl("reliefMoveFront").addEventListener("click", () => moveIcon("front"));
  ensureEl("reliefMoveBack").addEventListener("click", () => moveIcon("back"));
  ensureEl("reliefRemove").addEventListener("click", removeIcon);
}

function dragReliefIcon(event: D3DragEvent<SVGGElement, unknown, unknown>): void {
  const icon = getIconData(event.sourceEvent?.target);
  if (!icon) return;

  const dx = icon.x - event.x;
  const dy = icon.y - event.y;

  event.on("drag", (dragEvent: D3DragEvent<SVGGElement, unknown, unknown>) => {
    if (!Dialog.isOpen("reliefEditor") || !pack.relief.includes(icon)) return;
    icon.x = rn(dx + dragEvent.x, 2);
    icon.y = rn(dy + dragEvent.y, 2);
    redrawRelief();
  });
}

function restoreEditMode(): void {
  if (ensureEl("reliefBulkAdd").classList.contains("pressed")) enterBulkAddMode();
  else if (ensureEl("reliefBulkRemove").classList.contains("pressed")) enterBulkRemoveMode();
  else enterIndividualMode();
}

function updateReliefIconSelected(set: ReliefSet): void {
  const container = ensureEl("reliefIconsDiv");
  container.querySelectorAll("svg.pressed").forEach(icon => {
    icon.classList.remove("pressed");
  });
  if (!selectedIcon) return;
  const id = Relief.symbolId(selectedIcon, set);
  container.querySelector(`svg[data-symbol="${id}"]`)?.classList.add("pressed");
}

function updateReliefSizeInput(): void {
  if (!selectedIcon) return;
  const size = rn(selectedIcon.s * styles.relief.options.size); // the input is the drawn size
  ensureEl<HTMLInputElement>("reliefSize").value = ensureEl<HTMLInputElement>("reliefSizeNumber").value = String(size);
}

function showControls(shown: { size: boolean; radius: boolean; spacing: boolean; any: boolean }): void {
  ensureEl("reliefSizeDiv").hidden = !shown.size;
  ensureEl("reliefRadiusDiv").hidden = !shown.radius;
  ensureEl("reliefSpacingDiv").hidden = !shown.spacing;
  ensureEl("reliefIconsSeletionAny").toggleAttribute("hidden", !shown.any);
}

function enterIndividualMode(): void {
  ensureEl("reliefTools")
    .querySelectorAll("button.pressed")
    .forEach(b => {
      b.classList.remove("pressed");
    });
  ensureEl("reliefIndividual").classList.add("pressed");

  showControls({ size: true, radius: false, spacing: false, any: false });

  removeCircle();
  updateReliefSizeInput();
  applyDefaultViewboxEvents();
  clearMainTip();
  editingSession?.onModeChange(true);
}

function enterBulkAddMode(): void {
  ensureEl("reliefTools")
    .querySelectorAll("button.pressed")
    .forEach(b => {
      b.classList.remove("pressed");
    });
  ensureEl("reliefBulkAdd").classList.add("pressed");

  showControls({ size: true, radius: true, spacing: true, any: false });

  const reliefIconsDiv = ensureEl("reliefIconsDiv");
  const pressedType = reliefIconsDiv.querySelector("svg.pressed");
  if (pressedType?.id === "reliefIconsSeletionAny") {
    // if "any" is pressed, select first type (never the "any" placeholder itself)
    ensureEl("reliefIconsSeletionAny").classList.remove("pressed");
    reliefIconsDiv.querySelector("svg[data-type]")?.classList.add("pressed");
  }

  select<SVGElement, unknown>("#viewbox")
    .style("cursor", "crosshair")
    .call(drag<SVGElement, unknown>().on("start", dragToAdd))
    .on("touchmove mousemove", moveBrush);
  tip(t("Drag to place relief icons within radius"), true);
  editingSession?.onModeChange(false);
}

type BrushDrag = D3DragEvent<SVGElement, unknown, unknown>;

function moveBrush(this: SVGElement, event: Event): void {
  showMainTip();
  const point = getPointer(event, this);
  const radius = +ensureEl<HTMLInputElement>("reliefRadiusNumber").value;
  moveCircle(point[0], point[1], radius);
}

function dragToAdd(this: SVGElement, event: BrushDrag): void {
  const pressed = ensureEl("reliefIconsDiv").querySelector<SVGElement>("svg.pressed");
  const icon = pressed && pickedRef(pressed);
  if (!icon) {
    tip(t("Select icon"), false, "error");
    return;
  }
  const r = +ensureEl<HTMLInputElement>("reliefRadiusNumber").value;
  const spacing = +ensureEl<HTMLInputElement>("reliefSpacingNumber").value;
  const size = +ensureEl<HTMLInputElement>("reliefSizeNumber").value;
  const scale = styles.relief.options.size;
  // the style size scales the drawing about the anchor, so the centre is x + s / 2 at every size
  const tree = quadtree(pack.relief.map(({ x, y, s }) => [x + s / 2, y + s / 2] as [number, number]));

  const stroke = createBrushStroke(r / 2, (x, y) => {
    range(Math.ceil(r / 10)).forEach(() => {
      const a = Math.PI * 2 * Math.random();
      const rad = r * Math.random();
      const cx = x + rad * Math.cos(a);
      const cy = y + rad * Math.sin(a);

      if (tree.find(cx, cy, spacing)) return; // too close to existing icon
      if (pack.cells.h[Pack.findCell(cx, cy)!] < 20) return; // on water cell

      const h = rn((size / scale / 2) * (Math.random() * 0.4 + 0.8), 2); // the input is the drawn size
      tree.add([cx, cy]);
      Relief.insert({ ...icon, x: rn(cx - h, 2), y: rn(cy - h, 2), s: rn(h * 2, 2) });
    });
  });
  const [startX, startY] = getPointer(event, this);
  let started = false;

  event.on("drag", function (this: SVGElement, dragEvent: BrushDrag) {
    const [x, y] = getPointer(dragEvent, this);
    moveCircle(x, y, r);

    if (!started) {
      started = true;
      stroke.moveTo(startX, startY); // no stamps on a plain click
    }
    stroke.moveTo(x, y);
    redrawRelief();
  });
}

function enterBulkRemoveMode(): void {
  ensureEl("reliefTools")
    .querySelectorAll("button.pressed")
    .forEach(b => {
      b.classList.remove("pressed");
    });
  ensureEl("reliefBulkRemove").classList.add("pressed");

  showControls({ size: false, radius: true, spacing: false, any: true });

  select<SVGElement, unknown>("#viewbox")
    .style("cursor", "crosshair")
    .call(drag<SVGElement, unknown>().on("start", dragToRemove))
    .on("touchmove mousemove", moveBrush);
  tip(t("Drag to remove relief icons in radius"), true);
  editingSession?.onModeChange(false);
}

function dragToRemove(this: SVGElement, event: BrushDrag): void {
  const pressed = ensureEl("reliefIconsDiv").querySelector<SVGElement>("svg.pressed");
  if (!pressed) {
    tip(t("Select icon"), false, "error");
    return;
  }

  const r = +ensureEl<HTMLInputElement>("reliefRadiusNumber").value;
  const icon = pressed.dataset.symbol;
  const tree = quadtree<[number, number, ReliefIcon]>();
  for (const reliefIcon of pack.relief) {
    if (!matchesTypeTile(reliefIcon, icon)) continue;
    tree.add([reliefIcon.x + reliefIcon.s / 2, reliefIcon.y + reliefIcon.s / 2, reliefIcon]);
  }

  const stroke = createBrushStroke(r / 2, (x, y) => {
    const found = findAllInQuadtree(x, y, r, tree);
    if (!found.length) return;

    const removed = new Set(found.map(entry => entry[2]));
    for (const entry of found) tree.remove(entry);
    pack.relief = pack.relief.filter(reliefIcon => !removed.has(reliefIcon));
    if (selectedIcon && removed.has(selectedIcon)) selectedIcon = null;
    redrawRelief();
  });
  const [startX, startY] = getPointer(event, this);
  let started = false;

  event.on("drag", function (this: SVGElement, dragEvent: BrushDrag) {
    const [x, y] = getPointer(dragEvent, this);
    moveCircle(x, y, r);

    if (!started) {
      started = true;
      stroke.moveTo(startX, startY);
    }
    stroke.moveTo(x, y);
  });
}

function changeIconSize(): void {
  if (!selectedIcon || !ensureEl("reliefIndividual").classList.contains("pressed")) return;

  const size = +ensureEl<HTMLInputElement>("reliefSizeNumber").value / styles.relief.options.size; // the input is the drawn size
  const shift = (size - selectedIcon.s) / 2;
  selectedIcon.s = size;
  selectedIcon.x = rn(selectedIcon.x - shift, 2);
  selectedIcon.y = rn(selectedIcon.y - shift, 2);
  redrawRelief();
}

function changeIconsSet(): void {
  // an icon drawn with a library icon has no set to pin
  if (selectedIcon && "type" in selectedIcon && ensureEl("reliefIndividual").classList.contains("pressed")) {
    const set = ensureEl<HTMLSelectElement>("reliefEditorSet").value as ReliefSet | "";
    if (set) selectedIcon.set = set;
    else delete selectedIcon.set;
    redrawRelief();
  }
  void loadPreviews();
}

async function loadPreviews(): Promise<void> {
  const request = ++previewRequest;
  const container = ensureEl("reliefSetIcons");
  container.replaceChildren();
  const set = previewSet();
  try {
    await Icons.retry(Relief.iconSetId(set));
    if (request !== previewRequest || !container.isConnected) return;
    container.innerHTML = setIconsHtml(set);
    updateReliefIconSelected(set);
    await fitReliefArt(container, set);
  } catch {
    /* the loader reports the failed attempt */
  }
}

function changeIcon(this: SVGElement): void {
  if (this.classList.contains("pressed")) return;

  ensureEl("reliefIconsDiv")
    .querySelectorAll("svg.pressed")
    .forEach(b => {
      b.classList.remove("pressed");
    });
  this.classList.add("pressed");

  if (ensureEl("reliefIndividual").classList.contains("pressed") && selectedIcon) {
    const ref = pickedRef(this);
    if (!ref) return;
    replaceSelected({ ...ref, x: selectedIcon.x, y: selectedIcon.y, s: selectedIcon.s });
  }
}

function pickAnyIcon(): void {
  if (!selectedIcon) return void tip(t("Please select a relief icon on the map"), false, "error");
  const original = selectedIcon;
  Controllers.IconPicker.open({
    current: "icon" in original ? original.icon : "",
    live: true,
    onPick: id => {
      if (!selectedIcon) return;
      const { x, y, s } = original;
      replaceSelected(id ? { icon: id, x, y, s } : original);
      updateReliefIconSelected(previewSet());
    }
  });
}

function replaceSelected(replacement: ReliefIcon): void {
  const index = pack.relief.indexOf(selectedIcon!);
  if (index >= 0) pack.relief[index] = replacement;
  selectedIcon = replacement;
  redrawRelief();
}

function copyIcon(): void {
  if (!selectedIcon) return;

  let { x, y } = selectedIcon;
  do {
    x -= 3;
    y -= 3;
  } while (pack.relief.some(icon => icon.x === x && icon.y === y));

  const copy = { ...selectedIcon, x, y };
  pack.relief.push(copy); // the copy is placed on top of the other icons
  selectedIcon = copy;
  redrawRelief();
}

// move the icon to the top (front) or to the bottom (back) of the drawing order
function moveIcon(direction: "front" | "back"): void {
  if (!selectedIcon) return;

  const index = pack.relief.indexOf(selectedIcon);
  if (index < 0) return;

  pack.relief.splice(index, 1);
  if (direction === "front") pack.relief.push(selectedIcon);
  else pack.relief.unshift(selectedIcon);
  redrawRelief();
}

function removeIcon(): void {
  const isIndividual = ensureEl("reliefTools").querySelector("button.pressed")?.id === "reliefIndividual";
  const icon = ensureEl("reliefIconsDiv").querySelector<SVGElement>("svg.pressed")?.dataset.symbol;

  const doomed = isIndividual
    ? new Set(selectedIcon ? [selectedIcon] : [])
    : new Set(pack.relief.filter(reliefIcon => matchesTypeTile(reliefIcon, icon)));

  const message = isIndividual
    ? t("Are you sure you want to remove the icon?")
    : icon
      ? t("Are you sure you want to remove all {{icon}} icons ({{icons}})?", { icon, icons: doomed.size })
      : t("Are you sure you want to remove all icons ({{icons}})?", { icons: doomed.size });

  Dialog.confirm({
    title: t("Remove"),
    message,
    confirm: t("Remove"),
    onConfirm: () => {
      pack.relief = pack.relief.filter(reliefIcon => !doomed.has(reliefIcon));
      selectedIcon = null;
      redrawRelief();
      Dialog.close("reliefEditor");
    }
  });
}

function getIconData(element?: Element): ReliefIcon | null {
  if (element?.tagName !== "use") return null;
  const id = (element as SVGUseElement).dataset.id;
  return (id && getReliefIcon(id)) || null;
}

function closeReliefEditor(): void {
  previewRequest++;
  const wasUsingBrush = !ensureEl("reliefIndividual").classList.contains("pressed");
  select(Layers.get("relief").find()).on(".drag", null).classed("draggable", false);
  selectedIcon = null;
  removeCircle();
  if (wasUsingBrush) applyDefaultViewboxEvents();
  clearMainTip();
  Dialog.destroy("reliefEditor");
  const session = editingSession;
  editingSession = undefined;
  session?.onClose();
}

export const ReliefEditor = { open, openIcon };
