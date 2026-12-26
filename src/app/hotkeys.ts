import { hideOptions, toggleOptions } from "@/app/chrome/options-panel";
import { Controllers } from "@/controllers";
import { Layers } from "@/renderers/layers";
import { Services } from "@/services";
import { toggleSaveReminder } from "@/services/autosave";
import { Dialog } from "@/ui/dialog/dialog";
import { Camera } from "@/ui/map/camera";
import { t } from "@/utils/i18n";
import { findEl } from "@/utils/node-utils";
import { minmax } from "@/utils/number-utils";
import { getLayerByShortcut } from "./chrome/tabs/layers-tab";
import { regeneratePrompt } from "./lifecycle";

// Hotkeys, see github.com/Azgaar/Fantasy-Map-Generator/wiki/Hotkeys
document.addEventListener("keydown", handleKeydown);
document.addEventListener("keyup", handleKeyup);

function handleKeydown(event: KeyboardEvent): void {
  if (!allowHotkeys()) return; // in some cases (e.g. in a textarea) hotkeys are not allowed

  const { code, ctrlKey, metaKey, altKey, shiftKey } = event;
  if ((ctrlKey || metaKey) && code === "KeyS") {
    event.preventDefault();
    if (!event.repeat) Services.Save.toMachine(shiftKey); // keydown supplies the file picker's user activation
    return;
  }
  if (altKey && !ctrlKey && !shiftKey) event.preventDefault(); // disallow plain alt key combinations
  if (ctrlKey && ["KeyS", "KeyC"].includes(code)) event.preventDefault(); // disallow CTRL + S and CTRL + C
  if (["F1", "F2", "F6", "F9", "Tab"].includes(code)) event.preventDefault(); // disallow default Fn and Tab
  if (isBattleSpace(event)) event.preventDefault(); // a focused button is not pressed by it
}

function handleKeyup(event: KeyboardEvent): void {
  if (!allowHotkeys()) return; // in some cases (e.g. in a textarea) hotkeys are not allowed

  event.stopPropagation();
  if (options.map.viewOnly && !isBrowsingKey(event)) return;
  if (options.map.inspect && !isInspectKey(event)) return;

  const { code, key, ctrlKey, metaKey, shiftKey, altKey } = event;
  const ctrl = ctrlKey || metaKey || key === "Control";
  if (ctrl && code === "KeyS") return; // handled on keydown; don't toggle the states layer on release
  const shift = (shiftKey || key === "Shift") && !altKey;
  const altShift = altKey && (shiftKey || key === "Shift") && !ctrl;
  const layer = getLayerByShortcut(code);
  const brush = getVisibleBrush();

  if (isBattleSpace(event)) findEl("battleRun")?.click();
  else if (code === "Space") openOmnibar(event);
  else if (code === "F1") Services.ReleaseNotes.open();
  else if (code === "F2") regeneratePrompt();
  else if (code === "F6") Services.Save.toStorage();
  else if (code === "F9") Services.Load.quickLoad();
  else if (code === "Tab") toggleOptions(event);
  else if (code === "Escape") {
    Dialog.closeAll(undefined, { byEscape: true });
    hideOptions();
  } else if (code === "Delete") removeElementOnKey();
  else if (code === "KeyO" && findEl("canvas3d")) Controllers.View3d.toggleOptions();
  else if (ctrl && code === "KeyQ") toggleSaveReminder();
  else if (ctrl && code === "KeyC") Services.Save.toDropbox();
  else if (ctrl && code === "KeyZ") findEl("undo")?.click();
  else if (ctrl && code === "KeyY") findEl("redo")?.click();
  else if ((shift || altShift) && code === "KeyH") Controllers.HeightmapEditor.open();
  else if ((shift || altShift) && code === "KeyB") Controllers.BiomesEditor.open();
  else if ((shift || altShift) && code === "KeyS") Controllers.StatesOverview.open();
  else if ((shift || altShift) && code === "KeyP") Controllers.ProvincesEditor.open();
  else if ((shift || altShift) && code === "KeyD") Controllers.DiplomacyOverview.open();
  else if ((shift || altShift) && code === "KeyL") Controllers.LabelsOverview.open();
  else if ((shift || altShift) && code === "KeyC") Controllers.CulturesEditor.open();
  else if ((shift || altShift) && code === "KeyN") Controllers.NamesbasesOverview.open();
  else if ((shift || altShift) && code === "KeyZ") Controllers.ZonesEditor.open();
  else if ((shift || altShift) && code === "KeyR") Controllers.ReligionsEditor.open();
  else if ((shift || altShift) && code === "KeyY") Controllers.EmblemsEditor.openDefault();
  else if ((shift || altShift) && code === "KeyQ") Controllers.UnitsEditor.open();
  else if ((shift || altShift) && code === "KeyO") Controllers.NotesEditor.open();
  else if ((shift || altShift) && code === "KeyA") Controllers.ChartsOverview.open();
  else if ((shift || altShift) && code === "KeyT") Controllers.BurgsOverview.open();
  else if ((shift || altShift) && code === "KeyU") Controllers.RoutesOverview.open();
  else if ((shift || altShift) && code === "KeyF") Controllers.FeaturesOverview.open();
  else if ((shift || altShift) && code === "KeyV") Controllers.RiversOverview.open();
  else if ((shift || altShift) && code === "KeyM") Controllers.MilitaryOverview.open();
  else if ((shift || altShift) && code === "KeyK") Controllers.MarkersOverview.open();
  else if ((shift || altShift) && code === "KeyE") Controllers.CellInfo.open();
  else if ((shift || altShift) && code === "KeyG") Controllers.GoodsEditor.open();
  else if ((shift || altShift) && code === "KeyJ") Controllers.JourneysOverview.open();
  else if ((shift || altShift) && code === "KeyW") Controllers.WrapTool.open();
  else if ((shift || altShift) && code === "KeyX") Controllers.DevelopmentEditor.open();
  else if ((shift || altShift) && code === "Equal" && !brush) Controllers.MeasurersEditor.open();
  else if (key === "!") Controllers.BurgCreator.toggle();
  else if (key === "@") Controllers.LabelCreator.toggle();
  else if (key === "#") Controllers.MarkerCreator.toggle();
  else if (key === "$") Controllers.RiverAutoCreator.toggle();
  else if (key === "%") Controllers.RouteCreator.open();
  else if (code === "BracketRight") handleBracketSizeChange(code);
  else if (code === "BracketLeft" && handleBracketSizeChange(code)) return;
  else if (layer && !(code === "Equal" && (options.app.mode || brush))) Layers.toggle(layer);
  else if (code === "ArrowLeft") Camera.panBy(10, 0);
  else if (code === "ArrowRight") Camera.panBy(-10, 0);
  else if (code === "ArrowUp") Camera.panBy(0, 10);
  else if (code === "ArrowDown") Camera.panBy(0, -10);
  else if (key === "+" || key === "-" || key === "=") handleSizeChange(key, brush);
  else if (key === "0") Camera.reset(1000);
  else if (key === "1") Camera.setScale(1);
  else if (key === "2") Camera.setScale(2);
  else if (key === "3") Camera.setScale(3);
  else if (key === "4") Camera.setScale(4);
  else if (key === "5") Camera.setScale(5);
  else if (key === "6") Camera.setScale(6);
  else if (key === "7") Camera.setScale(7);
  else if (key === "8") Camera.setScale(8);
  else if (key === "9") Camera.setScale(9);
}

const BROWSING_CODES = [
  "Space",
  "F1",
  "F2",
  "F9",
  "Tab",
  "Escape",
  "KeyO",
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown"
];

/** Inspect keeps browsing keys and the overview/detail openers. Edit keys stay off. */
function isInspectKey(event: KeyboardEvent): boolean {
  if (isBrowsingKey(event)) return true;
  const { code, shiftKey, altKey, ctrlKey, metaKey } = event;
  if (ctrlKey || metaKey) return false;
  if (!(shiftKey || altKey)) return false;
  return [
    "KeyB",
    "KeyS",
    "KeyP",
    "KeyD",
    "KeyL",
    "KeyC",
    "KeyN",
    "KeyZ",
    "KeyR",
    "KeyY",
    "KeyQ",
    "KeyO",
    "KeyA",
    "KeyT",
    "KeyU",
    "KeyF",
    "KeyV",
    "KeyM",
    "KeyK",
    "KeyE",
    "KeyG",
    "KeyJ",
    "KeyX"
  ].includes(code);
}

/** The keys a view-only map answers: menu, search, info, new map, load, 3D options, pan, zoom and layers */
function isBrowsingKey({ code, key, ctrlKey, metaKey, altKey, shiftKey }: KeyboardEvent): boolean {
  if (ctrlKey || metaKey || altKey) return false;
  if (BROWSING_CODES.includes(code)) return true;
  if (/^[\d=+-]$/.test(key)) return !(shiftKey && code === "Equal"); // Shift + Equal opens the Measurers Editor
  return !shiftKey && !!getLayerByShortcut(code);
}

/** A plain Space while the battle screen is open starts or pauses the battle */
function isBattleSpace({ code, ctrlKey, metaKey, altKey, shiftKey }: KeyboardEvent): boolean {
  return code === "Space" && !ctrlKey && !metaKey && !altKey && !shiftKey && Dialog.isOpen("battleScreen");
}

// only a plain Space with nothing focused: a focused control keeps its own Space, a modified Space is not ours,
// and a visible brush tool owns Space for panning
function openOmnibar(event: KeyboardEvent): void {
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
  if (getVisibleBrush()) return;
  const active = document.activeElement;
  if (active && active !== document.body) return;
  Controllers.Omnibar.open();
}

function allowHotkeys(): boolean {
  const activeElement = document.activeElement as HTMLElement | null;
  const tagName = activeElement?.tagName;
  const contentEditable = activeElement?.contentEditable;
  if (["INPUT", "SELECT", "TEXTAREA"].includes(tagName ?? "")) return false;
  if (tagName === "DIV" && contentEditable === "true") return false;
  if (document.getSelection()?.toString()) return false;
  return true;
}

/** the size control of the brush the user is currently working with, if any is on screen */
function getVisibleBrush(): HTMLInputElement | null {
  const inputs = document.querySelectorAll<HTMLInputElement>("[data-brush-size]");
  return [...inputs].find(element => element.offsetParent) ?? null;
}

// "+", "-" and "=" keys on numpad. "=" is for "+" on Mac
function handleSizeChange(key: string, brush = getVisibleBrush()): void {
  if (brush) {
    const step = Number(brush.dataset.keyStep) || 5;
    const change = key === "-" ? -step : step;
    const min = Number(brush.getAttribute("min")) || 5;
    const max = Number(brush.getAttribute("max")) || 100;
    brush.value = String(minmax(+brush.value + change, min, max));
    brush.dispatchEvent(new Event("input", { bubbles: true })); // let the owning tool pick the new size up
    return;
  }

  const scaleBy = key === "+" ? 1.2 : 0.8;
  Camera.scaleBy(scaleBy); // if no brush elements displayed, zoom map
}

function handleBracketSizeChange(code: string): boolean {
  const isHeightmapBrushPressed = Boolean(findEl("brushesButtons")?.querySelector("button.pressed"));
  if (!isHeightmapBrushPressed && !getVisibleBrush()) return false;

  handleSizeChange(code === "BracketLeft" ? "-" : "+");
  return true;
}

function removeElementOnKey(): void {
  const fastDelete = Array.from(document.querySelectorAll<HTMLElement>("[role='dialog'] .fastDelete")).find(
    dialog => dialog.style.display !== "none"
  );
  if (fastDelete) fastDelete.click();

  const visibleDialogs = Array.from(document.querySelectorAll<HTMLElement>("[role='dialog']")).filter(
    dialog => dialog.style.display !== "none"
  );
  if (!visibleDialogs.length) return;

  visibleDialogs.forEach(dialog => {
    dialog.querySelectorAll("button").forEach(button => {
      if (button.textContent === t("Remove")) button.click();
    });
  });
}
