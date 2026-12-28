// The app window itself: the SVG layer scaffold, browser-level behaviours

import { Controllers } from "@/controllers";
import { Options } from "@/model/options/options-model";
import { Pins } from "@/model/options/pins";
import { Layers } from "@/renderers/layers";
import { Services } from "@/services";
import { parentOrigin } from "@/services/io/parent-save";
import { reapplyPinFocus } from "@/services/pin-focus";
import { ARROW_TIP_KEY } from "@/services/versioning";
import { Dialog } from "@/ui/dialog/dialog";
import { Camera } from "@/ui/map/camera";
import { fitMapToScreen } from "@/ui/map/canvas";
import { StatusLine } from "@/ui/status-line";
import { isElectron, isLocalhost } from "@/utils/environment";
import { sentences, t } from "@/utils/i18n";
import { ensureEl, findEl } from "@/utils/node-utils";

/** Wire the window up: the svg layer scaffold and the browser-level behaviours around it. Called by boot() */
export function initShell(): void {
  Layers.init(); // create the svg layer groups the renderers draw into
  translateShell();
  if (parentOrigin()) document.body.classList.add("embedded");

  window.addEventListener("resize", onResize);
  window.addEventListener("vite:preloadError", onChunkLoadError);
  addDragToUpload();
  initAssistantBubble();

  if (!isLocalhost() && !isElectron()) window.onbeforeunload = () => t("Are you sure you want to navigate away?");
  if (isElectron()) removeWebOnlyControls();
}

// the page template's own text: selector, text (null keeps it) and tooltip
const SHELL_TEXT: [string, string | null, string | null][] = [
  ["#optionsTrigger", null, t("Click to show the Menu")],
  ["#regenerate", t("New Map!"), t("Click to generate a new map")],
  ["#options .drag-trigger", null, t("Drag to move the Menu")],
  ["#optionsHide", null, t("Click to hide the Menu")],
  ["#layersTab", t("Layers"), t("Click to change map layers")],
  ["#styleTab", t("Style"), t("Click to open style editor")],
  ["#optionsTab", t("Options"), t("Click to change generation and UI options")],
  ["#toolsTab", t("Tools"), t("Click to open tools menu")],
  ["#aboutTab", t("About"), t("Click to see Generator info")],
  ["#newMapButton", t("New Map"), t("Generate a new map based on options")],
  ["#exportButton", t("Export"), t("Select format to download image or export map data")],
  [
    "#saveButton",
    parentOrigin() ? t("Backup") : t("Save"),
    parentOrigin() ? t("Download or back up the map file") : t("Save fully-functional map file")
  ],
  ["#loadButton", t("Load"), t("Load fully-functional map (.map or .gz formats)")],
  ["#zoomReset", t("Zoom Out", { context: "button" }), t("Reset map zoom")],
  ["#searchButton", t("Search", { context: "button" }), t("Search map and commands")],
  ["#heightmapFinalize > div", null, t("Drag to move the pane")],
  ["#finalizeHeightmap", t("Exit Customization"), t("Finalize the heightmap and exit the edit mode")],
  ["#assistantBubble", null, t("Azgaar Assistant")]
];

function translateShell(): void {
  for (const [selector, text, tip] of SHELL_TEXT) {
    const element = document.querySelector<HTMLElement>(selector);
    if (!element) continue;
    if (text !== null) element.textContent = text;
    if (tip !== null) element.dataset.tip = tip;
  }
  findEl("assistantBubble")?.setAttribute("aria-label", t("Azgaar Assistant"));
  // the first-visit hint stays until the options are first opened
  if (!localStorage.getItem(ARROW_TIP_KEY))
    StatusLine.pin("firstVisit", t("Click the arrow button for options. Zoom in to see the map in details"));
  const loading = findEl("loading-text")?.firstChild;
  if (loading) loading.textContent = t("Loading").toUpperCase();
}

/** Keep the next unpinned map request in step with the browser window. */
function onResize(): void {
  Options.set(config => {
    if (Pins.rolls("mapWidth") && window.innerWidth > 0) config.generation.graph.width = window.innerWidth;
    if (Pins.rolls("mapHeight") && window.innerHeight > 0) config.generation.graph.height = window.innerHeight;
  });
  fitMapToScreen();
  // an embedded map stays fitted to its frame, unless a location pin is holding the view
  if (parentOrigin()) {
    if (!reapplyPinFocus()) Camera.reset(0);
    Dialog.fitToViewport();
    fitEmbeddedOptionsPanel();
  }
}

/** Keep a dragged embedded menu inside the iframe after the frame changes size */
function fitEmbeddedOptionsPanel(): void {
  const panel = findEl("optionsContainer");
  if (!panel) return;
  const left = parseFloat(panel.style.left);
  const top = parseFloat(panel.style.top);
  if (!Number.isFinite(left) && !Number.isFinite(top)) return;

  const box = panel.getBoundingClientRect();
  const nextLeft = Math.min(Math.max(Number.isFinite(left) ? left : 0, 0), Math.max(window.innerWidth - box.width, 0));
  const nextTop = Math.min(Math.max(Number.isFinite(top) ? top : 0, 0), Math.max(window.innerHeight - box.height, 0));
  Object.assign(panel.style, { left: `${nextLeft}px`, top: `${nextTop}px`, right: "auto", bottom: "auto" });
}

/** The assistant's call button: always in the markup, shown only when the preference says so */
function initAssistantBubble(): void {
  const bubble = findEl("assistantBubble");
  if (!bubble) return;

  bubble.addEventListener("click", () => Controllers.Assistant.toggle());
}

/**
 * Each release replaces the content-hashed chunk files on the server, so a page opened before
 * the release 404s when it lazy-loads a chunk it has not requested yet ("Failed to fetch
 * dynamically imported module"). Offer a reload to pick up the new build. Offline the same error
 * means the chunk was never precached (it was not in the build the worker installed), so say that
 */
function onChunkLoadError(): void {
  if (!navigator.onLine) {
    Dialog.message({
      title: t("You are offline"),
      message: t("This part of the app was not downloaded before the connection was lost. Reconnect and try again")
    });
    return;
  }

  Dialog.confirm({
    title: t("New version released"),
    message: `${t("This part of the app failed to load because a new version was released while the page was open.")}<br>${sentences(t("Reload the page to get the new version"), t("If you have unsaved changes, save the map first"))}`,
    confirm: t("Reload"),
    cancel: t("Not now"),
    onConfirm: () => {
      window.onbeforeunload = null; // the user just confirmed the reload, don't ask again.
      location.reload();
    }
  });
}

/** Dropping a .map or .gz anywhere on the window opens it. Pull request from @evyatron */
function addDragToUpload(): void {
  ensureEl("statusLine").insertAdjacentHTML(
    "afterend",
    /* html */ `<div
      id="mapOverlay"
      style="display: none; position: absolute; inset: 0; align-items: center; justify-content: center; z-index: 10; pointer-events: none; text-align: center; background: rgba(0, 0, 0, 0.5); font-size: 2.4em; color: #fff5da; text-shadow: 0px 1px 4px #4c3a35"
    >${t("Drop a map file to open")}</div>`
  );
  const overlay = () => ensureEl("mapOverlay");

  document.addEventListener("dragover", event => {
    event.stopPropagation();
    event.preventDefault();
    overlay().style.display = "flex";
  });

  document.addEventListener("dragleave", () => {
    overlay().style.display = "none";
  });

  document.addEventListener("drop", event => {
    event.stopPropagation();
    event.preventDefault();

    const mapOverlay = overlay();
    mapOverlay.style.display = "none";

    const items = event.dataTransfer?.items;
    if (items?.length !== 1) return; // no files, or more than one
    const file = items[0].getAsFile();
    if (!file) return;

    if (!file.name.endsWith(".map") && !file.name.endsWith(".gz")) {
      return Dialog.message({
        title: t("Invalid file format"),
        message: t("Please upload a map file (.map or .gz formats) you have previously downloaded")
      });
    }

    mapOverlay.style.display = "flex";
    mapOverlay.innerHTML = `${t("Uploading")}<span>.</span><span>.</span><span>.</span>`;
    Dialog.closeAll();
    Services.Load.uploadMap(file, () => {
      mapOverlay.style.display = "none";
      mapOverlay.innerHTML = t("Drop a map file to open");
    });
  });
}

/** The app is a static site, but it fetches assets: opening index.html from disk cannot work */
export function warnIfServerless(): boolean {
  if (location.hostname) return false;

  const wiki = "https://github.com/Azgaar/Fantasy-Map-Generator/wiki/Run-FMG-locally";
  Dialog.message({
    title: t("Loading error"),
    width: "28em",
    message: t(
      "Fantasy Map Generator cannot run serverless. Follow the {{- instructions}} on how you can easily run a local web-server",
      {
        instructions: `<a href="${wiki}" target="_blank">${t("instructions")}</a>`
      }
    )
  });
  return true;
}

function removeWebOnlyControls(): void {
  findEl("getAppButton")?.remove();
  findEl("saveToDropboxButton")?.remove();
  findEl("loadFromDropbox")?.remove();
}
