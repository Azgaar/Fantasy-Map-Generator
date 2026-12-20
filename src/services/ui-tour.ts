// The interactive tour: a message window that walks the interface step by step and outlines the control it talks about

import { parentOrigin } from "@/services/io/parent-save";
import { Dialog } from "@/ui/dialog/dialog";
import type { DialogPosition } from "@/ui/dialog/position";
import { sentences, t } from "@/utils/i18n";
import { ensureEl } from "@/utils/node-utils";

interface TourStep {
  title: string;
  text: string;
  element?: string; // the control to outline; the window is centred without one
  side?: "top" | "right" | "bottom" | "low"; // where the window stands by the control; low is the bottom of the screen
  before?: () => void; // sets the stage: the menu and its tab
  editing?: boolean; // about editing, which a view-only map turns off
}

const DIALOG = "uiTour";
const HIGHLIGHT = "uiTourHighlight";
const GAP = 12; // px between a control and the window
const STYLE = /* html */ `<style>.${DIALOG} .dialog-title { white-space: normal; }</style>`; // long titles wrap

let steps: TourStep[] = [];
let current = -1; // the step shown, -1 when the tour is off
let target: Element | null = null; // the control of the step shown
const layoutWatch = new ResizeObserver(place); // the menu and its controls change size as content and fonts load

function getSteps(): TourStep[] {
  return [
    {
      title: t("Welcome to Fantasy Map Generator"),
      text: t(
        "This quick tour covers the essential controls. Use Next/Previous to navigate, or press Esc to exit at any time."
      ),
      before: closeMenu
    },
    {
      title: t("Navigate the Map"),
      text: t(
        "Scroll the mouse wheel to zoom in and out. Click and drag on the map to pan. Double-click a location to center on it."
      ),
      side: "low",
      before: closeMenu
    },
    {
      title: t("Hover Tooltips"),
      text: t(
        "Hover over any button (when the tour is over) to see what it does next to the pointer. On the map, the line at the bottom describes the burg, label or cell under the pointer, or else shows the hints of the tool in use. Click Next when you're ready to continue."
      ),
      side: "low",
      before: closeMenu
    },
    {
      title: t("Edit on the Map"),
      text: sentences(
        t("Click a label, burg, river, route or marker on the map to edit it"),
        t("Right-click any spot to list everything there")
      ),
      side: "low",
      editing: true,
      before: closeMenu
    },
    {
      title: t("Open the Options Menu"),
      text: t("Click this arrow button to open the main options panel where all configuration tabs live."),
      element: "#optionsTrigger",
      side: "right",
      before: closeMenu
    },
    {
      title: t("Layer Presets"),
      text: t(
        "Choose a preset to instantly show or hide common layer combinations: Political, Physical, Religions, and more."
      ),
      element: "#layersPreset",
      side: "bottom",
      before: () => openMenu("layersTab")
    },
    {
      title: t("Toggle Individual Layers"),
      text: t(
        "Click any layer name to toggle it on or off. The button at the end of the preset row changes the layer order."
      ),
      element: "#mapLayers",
      side: "right",
      before: () => openMenu("layersTab")
    },
    {
      title: t("Style Presets"),
      text: t(
        "Click to open the preset gallery and pick a color scheme for the map. The entire map's color palette updates instantly."
      ),
      element: "#stylePreset",
      side: "bottom",
      editing: true,
      before: () => openMenu("styleTab")
    },
    {
      title: t("Generation Options"),
      text: t(
        "Set world parameters like the number of cultures, states, and religions before generating a new map. UI preferences like tooltips and autosave are also here."
      ),
      element: "#optionsContent",
      side: "right",
      editing: true,
      before: () => openMenu("optionsTab")
    },
    {
      title: t("Tools Tab"),
      text: t(
        "The Tools tab gives you direct access to all of the map's editors: terrain, biomes, states, cultures, religions, routes, and more."
      ),
      element: "#toolsContent",
      side: "right",
      editing: true,
      before: () => openMenu("toolsTab")
    },
    {
      title: t("About & Resources"),
      text: t(
        "Find the Quick Start guide, video tutorials, hotkey reference, and changelog here. This generator is an open source fork of Azgaar's Fantasy Map Generator."
      ),
      element: "#aboutContent",
      side: "right",
      before: () => openMenu("aboutTab")
    },
    {
      title: t("New Map"),
      text: sentences(
        t("Click New Map to generate another world from the current options"),
        t("It replaces the map on screen, so save the one you want to keep first")
      ),
      element: "#newMapButton",
      side: "top",
      before: () => openMenu()
    },
    {
      title: t("Export"),
      text: t(
        "Click Export to open the export dialog where you can download the map as an SVG, PNG, or JPEG image, split it into tiles, or export the world data as JSON."
      ),
      element: "#exportButton",
      side: "top",
      before: () => openMenu()
    },
    {
      title: parentOrigin() ? t("Backup and Load Maps") : t("Save and Load Maps"),
      text: parentOrigin()
        ? t(
            "Click Backup to download a .map file preserving your entire world. Click Load to open a previously backed-up file and continue where you left off."
          )
        : t(
            "Click Save to download a .map file preserving your entire world. Click Load to open a previously saved file and continue where you left off."
          ),
      element: "#saveButton",
      side: "top",
      editing: true,
      before: () => openMenu()
    },
    {
      title: t("Search", { context: "button" }),
      text: t("Press Space to search the map and run commands"),
      element: "#searchButton",
      side: "top",
      before: () => openMenu()
    }
  ];
}

function start(): void {
  if (current !== -1) return;
  steps = getSteps().filter(step => !(step.editing && options.map.viewOnly));

  Dialog.closeAll();
  document.body.insertAdjacentHTML(
    "beforeend",
    /* html */ `<div id="${HIGHLIGHT}" style="position: fixed; z-index: 99; border-radius: 4px; outline: 2px solid #ed4337; pointer-events: none"></div>`
  );

  document.addEventListener("keydown", onKeydown, true);
  window.addEventListener("resize", place);
  show(0);
}

function show(index: number): void {
  const step = steps[index];
  if (!step) return;
  current = index;

  step.before?.();
  target = step.element ? document.querySelector(step.element) : null;
  layoutWatch.disconnect();
  layoutWatch.observe(ensureEl("options"));
  if (target) layoutWatch.observe(target);

  const isLast = index === steps.length - 1;
  Dialog.message({
    id: DIALOG,
    title: step.title,
    message: STYLE + step.text,
    className: DIALOG,
    width: "min(28em, calc(100vw - 32px))",
    footer: /* html */ `<span style="float: left; margin: 0.95em 0 0 0.6em; color: #666">${index + 1} / ${steps.length}</span>`,
    buttons: [
      { label: t("Previous"), onClick: () => move(-1) },
      { label: isLast ? t("Close") : t("Next"), onClick: () => isLast || move(1) }
    ],
    onClose: end
  });

  const [previous, next] = ensureEl(DIALOG)
    .closest(".dialog-window")!
    .querySelectorAll<HTMLButtonElement>(".dialog-buttonset > button");
  previous.disabled = index === 0;
  next.focus();
  place();
}

/** Put the outline and the window where the step's control stands now */
function place(): void {
  const step = steps[current];
  if (!step) return;
  const box = target?.getBoundingClientRect();
  const isShown = Boolean(box?.width && box.height);
  highlight(isShown ? box : undefined);
  Dialog.update(DIALOG, { position: getPosition(step.side, isShown ? target : null) });
}

/** Show the neighbouring step; false keeps the window, which the new step has replaced */
function move(shift: number): false {
  show(current + shift);
  return false;
}

function end(): void {
  if (current === -1) return;
  current = -1;
  document.removeEventListener("keydown", onKeydown, true);
  window.removeEventListener("resize", place);
  layoutWatch.disconnect();
  target = null;
  ensureEl(HIGHLIGHT).remove();
  closeMenu();
}

function highlight(box?: DOMRect): void {
  const outline = ensureEl(HIGHLIGHT);
  outline.hidden = !box;
  if (!box) return;

  const pad = 3;
  outline.style.left = `${box.left - pad}px`;
  outline.style.top = `${box.top - pad}px`;
  outline.style.width = `${box.width + pad * 2}px`;
  outline.style.height = `${box.height + pad * 2}px`;
}

function getPosition(side: TourStep["side"], of?: Element | null): DialogPosition {
  if (side === "low") return { my: "center bottom", at: "center bottom-60", of: window };
  if (of && side === "right") return { my: "left top", at: `right+${GAP} top`, of };
  if (of && side === "bottom") return { my: "left top", at: `left bottom+${GAP}`, of };
  if (of && side === "top") return { my: "left bottom", at: `left top-${GAP}`, of };
  return { my: "center", at: "center", of: window };
}

function onKeydown(event: KeyboardEvent): void {
  const { key } = event;
  const isTyping = event.target instanceof HTMLElement && event.target.closest("input, textarea, select");
  if (isTyping || !["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "Escape"].includes(key)) return;

  event.preventDefault();
  event.stopPropagation();
  if (key === "Escape") Dialog.close(DIALOG);
  else if (key === "ArrowRight" || key === "ArrowDown") show(current + 1);
  else show(current - 1);
}

function openMenu(tab?: string): void {
  if (ensureEl("options").style.display === "none") ensureEl("optionsTrigger").click();
  if (tab) ensureEl(tab).click();
}

function closeMenu(): void {
  if (ensureEl("options").style.display !== "none") ensureEl("optionsHide").click();
}

export const UiTour = { start };
