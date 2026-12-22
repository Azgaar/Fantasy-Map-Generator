import Alea from "alea";
import {
  type D3DragEvent,
  drag,
  easeSinInOut,
  hsl,
  interpolateRound,
  interpolateSpectral,
  lab,
  max,
  mean,
  range,
  scaleSequential,
  select
} from "d3";
import RgbQuant from "rgbquant";
import { Controllers } from "@/controllers";
import { HeightmapMoveTool } from "@/controllers/physical/heightmap/heightmap-move-tool";
import { placeImage } from "@/controllers/physical/image-placement";
import { heightmapTemplates } from "@/data/heightmap-templates";
import { ErasePipeline, GeographyErasePipeline } from "@/model/generation-pipeline";
import { Grid } from "@/model/graph/grid-generator";
import { MapRestoration } from "@/model/map-restoration";
import { Options } from "@/model/options/options-model";
import { HeightmapGenerator } from "@/model/physical/heightmap-generator";
import { getHeightUnitRatio, heightToMeters } from "@/model/units";
import { HeightmapColorSchemes } from "@/renderers/heightmap/heightmap-color-schemes";
import { Layers } from "@/renderers/layers";
import { moveCircle, removeCircle } from "@/renderers/overlays/brush-circle";
import { drawDrainage, removeDrainage } from "@/renderers/overlays/drainage";
import { undraw } from "@/renderers/undraw";
import { viewport } from "@/renderers/viewport/viewport";
import { Services } from "@/services";
import { getFileName } from "@/services/io/file-name";
import { Dialog } from "@/ui/dialog/dialog";
import { refreshEditors, showReports } from "@/ui/dialog/dialog-helpers";
import { dialogState } from "@/ui/dialog/state";
import { applyDefaultViewboxEvents } from "@/ui/map/viewbox-events";
import { redrawTracedImage, resetZoom } from "@/ui/map/zoom";
import { sortableList } from "@/ui/sortable-list";
import { StatusLine } from "@/ui/status-line";
import { toast } from "@/ui/toasts";
import { changeViewMode } from "@/ui/view-mode-switch";
import { last } from "@/utils/array-utils";
import { createBrushStroke } from "@/utils/brush-utils";
import { link, openURL, wiki } from "@/utils/common-utils";
import { createFileInput, downloadFile, uploadFile } from "@/utils/file-utils";
import { sentences, t } from "@/utils/i18n";
import { log } from "@/utils/logger";
import { ensureEl, findEl, getPointer } from "@/utils/node-utils";
import { lim, minmax, rn } from "@/utils/number-utils";
import { generateSeed } from "@/utils/probability-utils";

// the palette the image converter paints heights with: spectral, blue-low to red-high
const heightColor = scaleSequential(interpolateSpectral);

type FilterState = { cellType: "all" | "land" | "water" };
const dialogId = "heightmapEditor";
const EDITOR_OPTIONS = ["renderOcean", "showDrainage", "allowErosion"] as const; // the customization menu checkboxes
const historyLimit = 100;
let filterState: FilterState;
let edits: Uint8Array[] & { n: number } = Object.assign([], { n: 0 });
let templateInput: HTMLInputElement | null = null;
let riskBaseHeights: Uint8Array | null = null; // the heights of the map when Risk editing began
let converterInput: HTMLInputElement | null = null;

function open(options?: { mode?: string; tool?: string }): void {
  filterState = dialogState.get(dialogId, "filters", (): FilterState => ({ cellType: "all" }));
  if (!(["all", "land", "water"] as string[]).includes(filterState.cellType)) filterState.cellType = "all";
  dialogState.set(dialogId, "filters", filterState);
  const { mode, tool } = options || {};
  if (tool === "emptyOcean") grid.cells.h.fill(0);
  HeightmapGenerator.clearData(); // release the grid pinned by a previous editing session
  restartHistory();
  select<SVGElement, unknown>("#viewbox").selectAll("#heights").remove();
  select<SVGElement, unknown>("#viewbox")
    .insert("g", () => Layers.get("heightmap").getEl())
    .attr("id", "heights");

  if (!mode) showModeDialog(tool);
  else enterHeightmapEditMode(mode, tool);
}

addToolbarListeners();

function renderTemplateEditor(): void {
  Dialog.destroy("templateEditor");
  const html = /* html */ `<div id="templateEditor" class="dialog stable">
      <style>
        #templateEditor > div {
          margin: 1px 0;
        }
        #templateEditor #templateTools {
          display: inline-block;
          margin-bottom: -0.3em;
        }
        #templateEditor #templateTools > button {
          width: 1.8em;
          height: 1.6em;
          margin: 1px;
          padding: 0.1em 0.5em;
          float: left;
          font-size: 1.2em;
          font-family: var(--monospace);
        }
        #templateEditor #templateBody > div {
          border: 1px solid #a3a3a3;
          border-radius: 1px;
          background-image: linear-gradient(to right, #ffffff 0%, #fafafa 51%, #ebebeb 100%);
          margin: 1px 1px;
          padding: 0.1em 0.2em;
          height: 1.2em;
        }
        #templateEditor #templateBody > div:hover {
          border-color: #808080;
          background-image: linear-gradient(to right, #fcfcfc 0%, #ededed 51%, #dedede 100%);
        }
        #templateEditor #templateBody > div > div {
          display: inline-block;
        }
        #templateEditor #templateBody > div > span {
          float: right;
          margin-inline: 1px;
        }
        #templateEditor #templateBody > div > i {
          float: right;
        }
        #templateEditor #templateBody input,
        #templateEditor #templateBody select {
          width: 4.5em;
          height: 1em;
          border: 0;
          background-color: #ffffff95;
          color: #05044d;
          font-style: italic;
          font-family: var(--monospace);
        }
        #templateEditor #templateBody select {
          width: 8em;
          height: 1.4em;
          cursor: pointer;
          font-size: 0.9em;
        }
        #templateEditor #templateBody .icon-resize-vertical {
          cursor: row-resize;
          font-size: 0.9em;
          color: #555555;
          margin: 1px 1px;
          touch-action: none; /* a drag, not a scroll */
        }
        #templateEditor #templateBody .icon-check-empty,
        #templateEditor #templateBody .icon-check {
          width: 1.1em;
          cursor: pointer;
          color: #575957;
          font-size: 0.9em;
        }
      </style>
      <div id="templateTop">
        <i>${t("Select template")}: </i>
        <select id="templateSelect" style="width: 16em" data-prev="templateCustom" data-tip="${t("Select base template")}">
          <option value="custom" selected>${t("Custom")}</option>
          <option value="volcano">${t("Volcano")}</option>
          <option value="highIsland">${t("High Island")}</option>
          <option value="lowIsland">${t("Low Island")}</option>
          <option value="continents">${t("Continents")}</option>
          <option value="archipelago">${t("Archipelago")}</option>
          <option value="atoll">${t("Atoll")}</option>
          <option value="mediterranean">${t("Mediterranean")}</option>
          <option value="peninsula">${t("Peninsula")}</option>
          <option value="pangea">${t("Pangea")}</option>
          <option value="isthmus">${t("Isthmus")}</option>
          <option value="shattered">${t("Shattered")}</option>
          <option value="taklamakan">${t("Taklamakan")}</option>
          <option value="oldWorld">${t("Old World")}</option>
          <option value="fractious">${t("Fractious")}</option>
        </select>
      </div>
      <div id="templateTools">
        <button data-type="Hill" data-tip="${t("Hill: small blob")}">H</button>
        <button data-type="Pit" data-tip="${t("Pit: round depression")}">P</button>
        <button data-type="Range" data-tip="${t("Range: elongated elevation")}">R</button>
        <button data-type="Trough" data-tip="${t("Trough: elongated depression")}">T</button>
        <button data-type="Strait" data-tip="${t("Strait: centered vertical or horizontal depression")}">S</button>
        <button data-type="Mask" data-tip="${t("Mask: lower cells near edges or in map center")}">M</button>
        <button data-type="Invert" data-tip="${t("Invert heightmap along the axes")}">I</button>
        <button data-type="Add" data-tip="${t("Add or subtract value from all heights in range")}">+</button>
        <button data-type="Multiply" data-tip="${t("Multiply all heights in range by factor")}">*</button>
        <button
          data-type="Smooth"
          data-tip="${t("Smooth the map replacing cell heights by an average values of its neighbors")}"
        >
          ~
        </button>
      </div>
      <div id="templateBody" data-changed="0" class="table" style="padding: 2px 0">
        <div data-type="Hill">
          <div class="icon-check" data-tip="${t("Click to skip the step")}"></div>
          <div style="width: 4em">${t("Hill")}</div>
          <i class="icon-trash-empty pointer" data-tip="${t("Remove")}"></i>
          <i class="icon-resize-vertical" data-tip="${t("Drag to reorder")}"></i>
          <span
            >y:<input class="templateY" data-tip="${t("Y axis position in percentage (minY-maxY or Y)")}" value="47-53"
          /></span>
          <span
            >x:<input class="templateX" data-tip="${t("X axis position in percentage (minX-maxX or X)")}" value="65-75"
          /></span>
          <span
            >h:<input
              class="templateHeight"
              data-tip="${t("Blob maximum height, use hyphen to get a random number in range")}"
              value="90-100"
          /></span>
          <span
            >n:<input
              class="templateCount"
              data-tip="${t("Blobs to add, use hyphen to get a random number in range")}"
              value="1"
          /></span>
        </div>
      </div>
      <div id="templateBottom">
        <button id="templateRun" data-tip="${t("Execute the template")}" class="icon-play-circled2"></button>
        <button id="templateUndo" data-tip="${t("Undo the latest action")}" class="icon-ccw" disabled></button>
        <button id="templateRedo" data-tip="${t("Redo the action")}" class="icon-cw" disabled></button>
        <button id="templateSave" data-tip="${t("Download the template as a text file")}" class="icon-download"></button>
        <button id="templateLoad" data-tip="${t("Open previously downloaded template")}" class="icon-upload"></button>
        <button
          id="templateCA"
          data-tip="${t("Find or share custom template on Cartography Assets portal")}"
          class="icon-drafting-compass"
        ></button>
        <button
          id="templateTutorial"
          data-tip="${t("Open Template Editor Tutorial")}"
          class="icon-info"
        ></button>
        <label
          data-tip="${t("Enter seed for template to generate the same heightmap each time")}"
        >
          ${t("Seed")}: <input id="templateSeed" value="" type="number" min="1" max="999999999" step="1" style="width: 8em" />
        </label>
      </div>
    </div>`;
  ensureEl("dialogs").insertAdjacentHTML("beforeend", html);

  const $body = ensureEl("templateBody");

  sortableList($body, { items: "div", handle: ".icon-resize-vertical" }); // the steps are read in DOM order

  $body.addEventListener("click", (ev: Event) => {
    const el = ev.target as HTMLElement;
    if (el.classList.contains("icon-check")) {
      el.classList.remove("icon-check");
      el.classList.add("icon-check-empty");
      (el.parentElement as HTMLElement).style.opacity = "0.5";
      $body.dataset.changed = "1";
      return;
    }
    if (el.classList.contains("icon-check-empty")) {
      el.classList.add("icon-check");
      el.classList.remove("icon-check-empty");
      (el.parentElement as HTMLElement).style.opacity = "1";
      return;
    }
    if (el.classList.contains("icon-trash-empty")) {
      (el.parentElement as HTMLElement).remove();
    }
  });

  ensureEl("templateEditor").addEventListener("keypress", (event: Event) => {
    if ((event as KeyboardEvent).key === "Enter") {
      event.preventDefault();
      executeTemplate();
    }
  });

  ensureEl("templateTools").addEventListener("click", addStepOnClick);
  ensureEl("templateSelect").addEventListener("change", selectTemplate);
  ensureEl("templateRun").addEventListener("click", executeTemplate);
  ensureEl("templateCA").addEventListener("click", () =>
    openURL("https://cartographyassets.com/asset-category/specific-assets/azgaars-generator/templates")
  );
  ensureEl("templateTutorial").addEventListener("click", () => wiki("Heightmap-template-editor"));
  ensureEl("templateUndo").addEventListener("click", () => restoreHistory(edits.n - 1));
  ensureEl("templateRedo").addEventListener("click", () => restoreHistory(edits.n + 1));
  ensureEl("templateSave").addEventListener("click", downloadTemplate);
  ensureEl("templateLoad").addEventListener("click", pickTemplateFile);
}

function renderImageConverter(): void {
  Dialog.destroy("imageConverter");
  const editorHtml = /* html */ `<div id="imageConverter" class="dialog stable">
      <style>
        #heights .selectedCell {
          stroke-width: 1;
          stroke: #da3126;
        }
        #imageConverter .color-div {
          width: 3em;
          height: 1.5em;
          border: 1px #999 solid;
          cursor: pointer;
        }
        #imageConverter .color-div:hover {
          border-color: red;
        }
        #imageConverter #colorsSelect div {
          height: 1.7em;
          display: inline-block;
          cursor: pointer;
        }
        #imageConverter .hoveredColor {
          box-shadow: 0 0 1px 1px #717171;
        }
        #imageConverter .selectedColor {
          outline: 2px solid #f87b66;
        }
        #imageConverter .colorsContainer {
          display: grid;
          grid-template-columns: repeat(5, 1fr);
          gap: 0.2em 0.3em;
        }
      </style>
      <div id="convertImageButtons">
        <button id="convertImageLoad" data-tip="${t("Load image to convert")}" class="icon-upload"></button>
        <button
          id="convertAutoLum"
          data-tip="${t("Auto-assign colors based on liminosity (good for monochrome images)")}"
          class="icon-adjust"
        ></button>
        <button
          id="convertAutoHue"
          data-tip="${t("Auto-assign colors based on hue (good for colored images)")}"
          class="icon-paint-roller"
        ></button>
        <button
          id="convertAutoFMG"
          data-tip="${t("Auto-assign colors using generator scheme (for exported colored heightmaps)")}"
          class="icon-layer-group"
        ></button>
        <button id="convertColorsButton" data-tip="${t("Set maximum number of colors")}" class="icon-signal"></button>
        <input id="convertColors" value="100" style="display: none" />
        <button
          id="convertCancel"
          data-tip="${t("Cancel the conversion. Previous heightmap will be restored")}"
          class="icon-cancel"
        ></button>
      </div>
      <div data-tip="${t("Set opacity of the loaded image")}" style="padding-top: 0.4em">
        <i>${t("Overlay opacity")}:</i><br />
        <input id="convertOverlay" type="range" min="0" max="1" step=".01" value="0" style="width: 12.6em" />
        <input id="convertOverlayNumber" type="number" min="0" max="1" step=".01" value="0" style="width: 4.2em" />
      </div>
      <div data-tip="${t("Select a color to assign a height value")}" id="colorsSelect" style="display: none">
        <i>${t("Set height")}: </i>
        <span id="colorsSelectValue"></span>
        <span>(<span id="colorsSelectFriendly">0</span>)</span><br />
        <div id="imageConverterPalette"></div>
      </div>
      <div data-tip="${t("Select a color to re-assign the height value")}" id="colorsAssigned" style="display: none">
        <i>${t("Assigned colors")} (<span id="colorsAssignedNumber"></span>):</i>
        <div id="colorsAssignedContainer" class="colorsContainer"></div>
      </div>
      <div data-tip="${t("Select a color to assign a height value")}" id="colorsUnassigned" style="display: none">
        <i>${t("Unassigned colors")} (<span id="colorsUnassignedNumber"></span>):</i>
        <div id="colorsUnassignedContainer" class="colorsContainer"></div>
      </div>
      <button
        id="convertComplete"
        data-tip="${sentences(t("Complete the conversion"), t("All unassigned colors will be considered as ocean"))}"
        style="margin: 0.4em 0"
        class="glow"
      >
        ${t("Complete the conversion")}
      </button>
    </div>`;
  ensureEl("dialogs").insertAdjacentHTML("beforeend", editorHtml);

  // add color pallete
  select("#imageConverterPalette")
    .selectAll("div")
    .data(range(101))
    .enter()
    .append("div")
    .attr("data-color", (i: number) => i)
    .style("background-color", (i: number) => heightColor(1 - (i < 20 ? i - 5 : i) / 100))
    .style("width", (i: number) => (i < 40 || i > 68 ? ".2em" : ".1em"))
    .on("touchmove mousemove", showPalleteHeight)
    .on("click", assignHeight);

  ensureEl("convertImageLoad").addEventListener("click", pickConverterImage);
  ensureEl("convertAutoLum").addEventListener("click", () => autoAssing("lum"));
  ensureEl("convertAutoHue").addEventListener("click", () => autoAssing("hue"));
  ensureEl("convertAutoFMG").addEventListener("click", () => autoAssing("scheme"));
  ensureEl("convertColorsButton").addEventListener("click", setConvertColorsNumber);
  ensureEl("convertComplete").addEventListener("click", applyConversion);
  ensureEl("convertCancel").addEventListener("click", cancelConversion);
  ensureEl<HTMLInputElement>("convertOverlay").addEventListener("input", function (this: HTMLInputElement) {
    setOverlayOpacity(+this.value);
  });
  ensureEl<HTMLInputElement>("convertOverlayNumber").addEventListener("input", function (this: HTMLInputElement) {
    setOverlayOpacity(+this.value);
  });
}

let storedLayers: string[] = [];

function addToolbarListeners(): void {
  ensureEl("paintBrushes").addEventListener("click", openBrushesPanel);
  ensureEl("applyTemplate").addEventListener("click", openTemplateEditor);
  ensureEl("convertImage").addEventListener("click", openImageConverter);
  ensureEl("heightmapPreview").addEventListener("click", toggleHeightmapPreview);
  ensureEl("heightmap3DView").addEventListener("click", changeViewMode);
  ensureEl("finalizeHeightmap").addEventListener("click", finalizeHeightmap);
  for (const key of EDITOR_OPTIONS) {
    ensureEl<HTMLInputElement>(key).addEventListener("change", function () {
      Options.set(o => (o.app.heightmapEditor[key] = this.checked));
      if (key === "renderOcean") mockHeightmap();
      if (key !== "renderOcean") toggleDrainage();
    });
  }
}

function toggleDrainage(): void {
  if (options.app.heightmapEditor.showDrainage) redrawDrainage();
  else removeDrainage();
}

// the overlay follows the heightmap, the erosion setting and the lake elevation limit, while the editor is active
function redrawDrainage(): void {
  if (options.app.mode !== "heightmap" || !options.app.heightmapEditor.showDrainage) return;
  // erosion turns deep depressions into lakes, but not in Keep mode where it never runs
  const mode = ensureEl("heightmapEditMode").innerHTML;
  drawDrainage(mode !== "keep" && options.app.heightmapEditor.allowErosion);
}

function showModeDialog(tool?: string): void {
  Dialog.message({
    title: t("Edit Heightmap"),
    message: /* html */ `${t("Heightmap is a core element on which all other data (rivers, burgs, states etc) is based. So the best edit approach is to erase the secondary data and let the system automatically regenerate it on edit completion.")}
    <p>${t("Erase mode also allows you Convert an Image into a heightmap or use Template Editor.")}</p>
    <p>${t("You can keep the data, but you won't be able to change the coastline.")}</p>
    <p>${t("Try risk mode to change the coastline and keep the data. The data will be restored as much as possible, but it can cause unpredictable errors.")}</p>
    <p>${t("Please {{- save}} before editing the heightmap!", {
      save: `<span id="modeDialogSave" style="cursor: pointer; text-decoration: underline">${t("save the map")}</span>`
    })}</p>
    <p style="margin-bottom: 0">${t("Check out {{- wiki}} for guidance.", {
      wiki: link("https://github.com/Azgaar/Fantasy-Map-Generator/wiki/Heightmap-customization", t("wiki"))
    })}</p>`,
    width: "28em",
    buttons: [
      { label: t("Erase"), onClick: () => enterHeightmapEditMode("erase", tool) },
      { label: t("Keep"), onClick: () => enterHeightmapEditMode("keep", tool) },
      { label: t("Risk"), onClick: () => enterHeightmapEditMode("risk", tool) },
      { label: t("Cancel") }
    ]
  });
  ensureEl("modeDialogSave").addEventListener("click", () => Services.Save.toMachine());
}

function enterHeightmapEditMode(mode: string, tool?: string): void {
  storedLayers = Layers.state.active;
  Layers.set([]); // turn off all layers

  options.app.mode = "heightmap";
  Dialog.closeAll();
  pinModeHint();

  ensureEl("options")
    .querySelectorAll<HTMLElement>(".tabcontent")
    .forEach(tabcontent => {
      tabcontent.style.display = "none";
    });
  ensureEl("options").querySelector(".tab > .active")!.classList.remove("active");
  ensureEl("heightmapMenu").style.display = "block";
  ensureEl("toolsTab").classList.add("active");
  ensureEl("heightmapEditMode").innerHTML = mode;
  for (const key of EDITOR_OPTIONS) ensureEl<HTMLInputElement>(key).checked = options.app.heightmapEditor[key];

  ensureEl("geographyOnlyBox").style.display = mode === "erase" ? "inline-block" : "none";
  ensureEl<HTMLInputElement>("geographyOnly").checked =
    tool === "emptyOcean" ||
    (pack.cultures.length === 1 &&
      pack.burgs.length === 1 &&
      pack.states.length === 1 &&
      !pack.cells.pop.some(Boolean));
  if (mode === "erase") {
    undraw();
    filterState.cellType = "all";
  } else if (mode === "keep") {
    Layers.get("landmass").getEl().replaceChildren();
    filterState.cellType = "land";
  } else if (mode === "risk") {
    riskBaseHeights = grid.cells.h.slice();
    select<SVGElement, unknown>("#deftemp").selectAll("#land, #water, #sea").selectAll("path").remove();
    select<SVGElement, unknown>("#deftemp").select("#featurePaths").selectAll("path").remove();
    for (const [layer, selector, child] of [
      ["coastline", "use"],
      ["lakes", "path"],
      ["ocean", "path", "oceanLayers"]
    ] as const)
      for (const el of Array.from(Layers.get(layer).find(document, child)?.querySelectorAll(selector) ?? []))
        el.remove();
    filterState.cellType = "all";
  }
  const cellTypeFilterEl = findEl<HTMLSelectElement>("cellTypeFilter");
  if (cellTypeFilterEl) cellTypeFilterEl.value = filterState.cellType;
  dialogState.set(dialogId, "filters", filterState);

  // show convert and template buttons for Erase mode only
  ensureEl("applyTemplate").style.display = mode === "erase" ? "inline-block" : "none";
  ensureEl("convertImage").style.display = mode === "erase" ? "inline-block" : "none";

  // hide erosion checkbox if mode is Keep
  ensureEl("allowErosionBox").style.display = mode === "keep" ? "none" : "inline-block";

  // show finalize button
  const heightmapFinalize = ensureEl("heightmapFinalize");
  if (!sessionStorage.getItem("noExitButtonAnimation")) {
    sessionStorage.setItem("noExitButtonAnimation", "true");
    heightmapFinalize.style.opacity = "0";
    const width = 12 * +ensureEl<HTMLInputElement>("uiSize").value * 11;
    heightmapFinalize.style.right = `${(viewport.width - width) / 2}px`;
    heightmapFinalize.style.bottom = `${viewport.height / 2}px`;
    heightmapFinalize.style.transform = "scale(2)";
    heightmapFinalize.style.display = "block";
    select("#heightmapFinalize")
      .transition()
      .duration(1000)
      .style("opacity", 1)
      .transition()
      .duration(2000)
      .ease(easeSinInOut)
      .style("right", "10px")
      .style("bottom", "10px")
      .style("transform", "scale(1)");
  } else heightmapFinalize.style.display = "block";

  const layersPreset = ensureEl<HTMLSelectElement>("layersPreset");
  layersPreset.value = "heightmap";
  layersPreset.disabled = true;
  mockHeightmap();
  redrawDrainage();

  select<SVGElement, unknown>("#viewbox").on("touchmove mousemove", moveCursor);
  select<SVGSVGElement, unknown>("#map").on("dblclick.zoom", null);

  if (tool === "templateEditor") openTemplateEditor();
  else if (tool === "imageConverter") openImageConverter();
  else openBrushesPanel();
}

function moveCursor(this: SVGElement, event: Event): void {
  const [x, y] = getPointer(event, this);
  const cell = Grid.findCell(x, y);
  ensureEl("heightmapInfoX").innerHTML = String(rn(x));
  ensureEl("heightmapInfoY").innerHTML = String(rn(y));
  ensureEl("heightmapInfoCell").innerHTML = String(cell);
  ensureEl("heightmapInfoHeight").innerHTML = `${grid.cells.h[cell]} (${getFriendlyHeight(grid.cells.h[cell])})`;

  // move radius circle if drag mode is active (brushes panel may not be the open tool)
  const pressed = findEl("brushesButtons")?.querySelector<HTMLElement>("button.pressed");
  if (!pressed) return;

  if (pressed.id === "brushLine") {
    select(Layers.get("debug").find()).select("line").attr("x2", x).attr("y2", y);
    return;
  }

  if (pressed.id === "brushFill" || pressed.id === "brushMove") {
    removeCircle();
    return;
  }

  moveCircle(x, y, ensureEl<HTMLInputElement>("heightmapBrushRadius").valueAsNumber);
}

// get user-friendly (real-world) height value from map data
function getFriendlyHeight(h: number): string {
  return `${rn(heightToMeters(h) * getHeightUnitRatio())} ${options.map.units.height.unit}`;
}

// Exit customization mode
async function finalizeHeightmap(): Promise<void> {
  if (grid.cells.h.filter(height => height >= 20).length < 200) {
    toast(t("Insufficient land area. There should be at least 200 land cells!"), "error");
    return;
  }

  edits = Object.assign([], { n: 0 });
  setHistoryButtonsDisabled(true, true);
  HeightmapGenerator.clearData(); // the edited grid is no longer needed once the editor is left

  options.app.mode = null;
  ensureEl("heightmapMenu").style.display = "none";
  if (ensureEl("options").querySelector<HTMLElement>(".tab > button.active")!.id === "toolsTab") {
    ensureEl("toolsContent").style.display = "block";
  }
  ensureEl<HTMLSelectElement>("layersPreset").disabled = false;
  ensureEl("heightmapFinalize").style.display = "none"; // hide finalize button

  Dialog.closeAll();
  applyDefaultViewboxEvents();
  StatusLine.unpin("heightmap");
  resetZoom();

  findEl("preview")?.remove();
  if (findEl("canvas3d")) {
    void Controllers.View3d.enterStandard();
  }

  const mode = ensureEl("heightmapEditMode").innerHTML;
  let regenerated = false; // only a finished erase run has reports to show

  try {
    if (mode === "erase") {
      await regenerateErasedData();
      regenerated = true;
    } else if (mode === "keep") restoreKeptData();
    else if (mode === "risk") restoreRiskedData();
  } catch (error) {
    // the editor is exited anyway, so the user isn't stuck in it; a Risk edit leaves the map as it was
    log.error(error);
    const failed = t("Failed to apply the edited heightmap: {{error}}", { error: (error as Error).message });
    toast(mode === "risk" ? sentences(failed, t("The map is unchanged")) : failed, "error");
  }
  riskBaseHeights = null;

  select<SVGElement, unknown>("#viewbox").selectAll("#heights").remove();
  removeDrainage();
  Layers.draw("ocean", "landmass", "lakes", "coastline");
  Layers.set(storedLayers);
  if (regenerated) showReports();
}

async function regenerateErasedData(): Promise<void> {
  pack.cultures = [];
  pack.burgs = [];
  pack.states = [];
  pack.provinces = [];
  pack.religions = [];
  pack.relief = [];
  pack.zones = [];

  const erosionAllowed = options.app.heightmapEditor.allowErosion;
  const pipeline = ensureEl<HTMLInputElement>("geographyOnly").checked ? GeographyErasePipeline : ErasePipeline;
  await pipeline.run({ erosion: erosionAllowed });
}

function restoreKeptData(): void {
  for (const i of pack.cells.i) {
    pack.cells.h[i] = grid.cells.h[pack.cells.g[i]];
  }
}

function restoreRiskedData(): void {
  const edited = grid.cells.h;
  grid.cells.h = riskBaseHeights!; // the map is consistent again, so a failed edit can roll back to it
  MapRestoration.applyHeights(edited, { erosion: options.app.heightmapEditor.allowErosion });
  refreshEditors();
  select(Layers.get("ice").find()).selectAll("*").remove();
}

/** The mode's hint, with the number of cells the last edit changed */
function pinModeHint(changed?: number): void {
  const hint = t("Heightmap edit mode is active. Click on “Exit Customization” to finalize the heightmap");
  const count = changed === undefined ? [] : [t("Cells changed: {{cells}}", { cells: changed })];
  StatusLine.pin("heightmap", sentences(hint, ...count));
}

// trigger heightmap redraw and history update if at least 1 cell is changed
function updateHeightmap(): void {
  const prev = last(edits);
  const changed = grid.cells.h.reduce((s: number, h: number, i: number) => (h !== prev[i] ? s + 1 : s), 0);
  pinModeHint(changed);
  if (!changed) return;

  const cellTypeFilter = findEl<HTMLSelectElement>("cellTypeFilter")?.value ?? filterState.cellType;
  // check ocean cells are not changed if only land edit is allowed
  if (cellTypeFilter === "land") {
    for (const i of grid.cells.i) {
      if (prev[i] < 20 || grid.cells.h[i] < 20) grid.cells.h[i] = prev[i];
    }
  }

  // check land cells are not changed if only water edit is allowed
  if (cellTypeFilter === "water") {
    for (const i of grid.cells.i) {
      if (prev[i] >= 20 || grid.cells.h[i] >= 20) grid.cells.h[i] = prev[i];
    }
  }

  mockHeightmap();
  updateHistory();
}

const getColor = (value: number): string => HeightmapColorSchemes.getColor(value);

// draw or update heightmap
function mockHeightmap(): void {
  const cellIds = Array.from(grid.cells.i);
  const data = options.app.heightmapEditor.renderOcean ? cellIds : cellIds.filter(i => grid.cells.h[i] >= 20);

  select<SVGElement, unknown>("#viewbox")
    .select("#heights")
    .selectAll<SVGPolygonElement, number>("polygon")
    .data<number>(data)
    .join("polygon")
    .attr("points", (d: number) => String(Grid.getPolygon(d)))
    .attr("id", (d: number) => `cell${d}`)
    .attr("fill", (d: number) => getColor(grid.cells.h[d]));
}

// draw or update heightmap for a selection of cells
function mockHeightmapSelection(selection: number[]): void {
  const renderOcean = options.app.heightmapEditor.renderOcean;

  selection.forEach(i => {
    let cell = select<SVGElement, unknown>("#viewbox").select("#heights").select<SVGPolygonElement>(`#cell${i}`);
    if (!renderOcean && grid.cells.h[i] < 20) {
      cell.remove();
      return;
    }

    if (!cell.size()) {
      cell = select<SVGElement, unknown>("#viewbox")
        .select("#heights")
        .append("polygon")
        .attr("points", String(Grid.getPolygon(i)))
        .attr("id", `cell${i}`);
    }
    cell.attr("fill", getColor(grid.cells.h[i]));
  });
}

function updateStatistics(): void {
  const landCells = grid.cells.h.reduce((s: number, h: number) => (h >= 20 ? s + 1 : s), 0);
  ensureEl("landmassCounter").textContent = `${landCells} (${rn((landCells / grid.cells.i.length) * 100)}%)`;
  ensureEl("landmassAverage").textContent = String(rn(mean(grid.cells.h) ?? 0));
}

// the brushes panel's and template editor's undo/redo buttons only exist once rendered,
// which happens after a heightmap edit mode is chosen — so they must be looked up defensively
function setHistoryButtonsDisabled(undo: boolean, redo: boolean): void {
  const setPair = (undoId: string, redoId: string) => {
    const undoEl = findEl<HTMLButtonElement>(undoId);
    if (undoEl) undoEl.disabled = undo;
    const redoEl = findEl<HTMLButtonElement>(redoId);
    if (redoEl) redoEl.disabled = redo;
  };
  setPair("undo", "redo");
  setPair("templateUndo", "templateRedo");
}

function updateHistory(noStat?: string): void {
  const step = edits.n;
  edits = Object.assign(edits.slice(0, step), { n: step + 1 });
  edits[step] = grid.cells.h.slice();

  // drop the oldest snapshots and shift the cursor with them, keeping the relative undo position
  if (edits.length > historyLimit) {
    const removed = edits.length - historyLimit;
    edits.splice(0, removed);
    edits.n -= removed;
  }

  setHistoryButtonsDisabled(edits.n <= 1, true);
  if (!noStat) {
    updateStatistics();
    redrawDerivedViews();
  }
}

// the views derived from the heightmap: the preview, the 3D scene and the drainage overlay
function redrawDerivedViews(): void {
  if (findEl("preview")) drawHeightmapPreview();
  if (findEl("canvas3d")) Controllers.View3d.redraw();
  redrawDrainage();
}

// restoreHistory
function restoreHistory(step: number): void {
  edits.n = step;
  setHistoryButtonsDisabled(edits.n <= 1, edits.n >= edits.length);
  if (edits[edits.n - 1] === undefined) return;
  grid.cells.h = edits[edits.n - 1].slice();
  HeightmapMoveTool.clear(); // the selection border would sit where the terrain no longer is
  mockHeightmap();
  updateStatistics();
  redrawDerivedViews();
}

// restart edits from 1st step
function restartHistory(): void {
  edits = Object.assign([], { n: 0 });
  setHistoryButtonsDisabled(true, true);
  updateHistory();
}

function openBrushesPanel(): void {
  if (findEl("brushesPanel")) return;
  renderBrushesPanel();

  Dialog.open("brushesPanel", {
    title: t("Paint Brushes"),
    position: { my: "right top", at: "right-10 top+10", of: "svg" },
    onClose: closeBrushesPanel
  });
}

function renderBrushesPanel(): void {
  Dialog.destroy("brushesPanel");

  const moveButton = /* html */ `<button id="brushMove" data-tip="${t("Move: select an area, then drag it to a new place. Shift + drag selects with a lasso, Alt + drag moves a copy")}">
        <svg viewBox="0 0 100 100" height="1em" width="1.6em">
          <path d="M8 8 h54 v54 h-54z" fill="none" stroke="#000" stroke-width="6" stroke-dasharray="12 8" />
          <path d="M40 40 L92 92 M92 92 h-24 M92 92 v-24" fill="none" stroke="#000" stroke-width="7" />
        </svg>
      </button>`;

  const html = /* html */ `<div id="brushesPanel" class="dialog stable">
    <style>
      #brushesPanel > div {
        margin: 2px 0;
      }
      /* the line tool's line and end point on the map */
      line#brushCircle {
        stroke: #373737;
        stroke-width: 1.5px;
        stroke-dasharray: 7;
        stroke-linecap: butt;
        fill: none;
      }
      .lineCircle {
        r: calc(6 * var(--px));
        stroke-width: calc(2 * var(--px));
      }
      #brushesPanel #brushesButtons > button {
        padding: 0.3em;
      }
      #brushesPanel #brushesButtons svg {
        pointer-events: none;
      }
      #brushesPanel #rescaleLower,
      #brushesPanel #rescaleHigher,
      #brushesPanel #rescaleModifier {
        width: 3.7em;
      }
    </style>
    <div id="brushesButtons" style="display: inline-block">
      <button id="brushRaise" data-tip="${t("Raise brush: increase height of cells in radius by Power value")}">
        <svg viewBox="15 15 70 70" height="1em" width="1.6em">
          <path d="m20,39 h60 M50,85 v-35 l-12,8 m12,-8 l12,8" fill="none" stroke="#000" stroke-width="5" />
        </svg>
      </button>
      <button id="brushElevate" data-tip="${t("Elevate brush: drag to gradually increase height of cells in radius by Power value")}">
        <svg viewBox="15 15 70 70" height="1em" width="1.6em">
          <path d="m20,50 q30,-35 60,0 M50,85 v-35 l-12,8 m12,-8 l12,8" fill="none" stroke="#000" stroke-width="5" />
        </svg>
      </button>
      <button id="brushLower" data-tip="${t("Lower brush: drag to decrease height of cells in radius by Power value")}">
        <svg viewBox="15 15 70 70" height="1em" width="1.6em">
          <path d="M50,30 v35 l-12,-8 m12,8 l12,-8 M20,78 h60" fill="none" stroke="#000" stroke-width="5" />
        </svg>
      </button>
      <button id="brushDepress" data-tip="${t("Depress brush: drag to gradually decrease height of cells in radius by Power value")}">
        <svg viewBox="15 15 70 70" height="1em" width="1.6em">
          <path d="M50,30 v35 l-12,-8 m12,8 l12,-8 M20,63 q30,35 60,0" fill="none" stroke="#000" stroke-width="5" />
        </svg>
      </button>
      <button id="brushAlign" data-tip="${t("Align brush: drag to set height of cells in radius to height of the cell at mousepoint")}">
        <svg viewBox="15 15 70 70" height="1em" width="1.6em">
          <path d="m20,50 h56 m0,20 h-56" fill="none" stroke="#000" stroke-width="5" />
        </svg>
      </button>
      <button id="brushSmooth" data-tip="${t("Smooth brush: drag to level height of cells in radius to height of adjacent cells")}">
        <svg viewBox="15 15 70 70" height="1em" width="1.6em">
          <path d="m15,60 q15,-15 30,0 q15,15 35,0" fill="none" stroke="#000" stroke-width="5" />
        </svg>
      </button>
      <button id="brushDisrupt" data-tip="${t("Disrupt brush: drag to randomize height of cells in radius based on Power value")}">
        <svg viewBox="15 15 70 70" height="1em" width="1.6em">
          <path d="m15,63 l15,-13 15,20 15,-20 15,19 15,-14" fill="none" stroke="#000" stroke-width="5" />
        </svg>
      </button>
      <button id="brushFill" data-tip="${t("Fill: click enclosed water or same-height land area to create a cone blob")}">
        <svg viewBox="20 10 60 60" height="1em" width="1.6em">
          <path d="M30,70 h40 M30,70 q0,-20 20,-20 q20,0 20,20" fill="none" stroke="#000" stroke-width="5" />
          <path d="M50,20 v25 M50,20 l-10,8 M50,20 l10,8" fill="none" stroke="#000" stroke-width="5" />
        </svg>
      </button>
      <button id="brushLine" data-tip="${t("Line: select two points to change heights along the line")}">
        <svg viewBox="0 -5 100 100" height="1em" width="1.6em">
          <path d="M0 90 L100 10" fill="none" stroke="#000" stroke-width="7"></path>
        </svg>
      </button>
      ${moveButton}
    </div>
    <div id="brushesSliders" style="display: none">
      <div data-tip="${sentences(t("Change brush size"), t("Shortcut: + to increase; – to decrease"))}">
        <slider-input id="heightmapBrushRadius" data-brush-size min="1" max="100" value="25">
          <div style="width: 3.5em">${t("Radius")}:</div>
        </slider-input>
      </div>
      <div data-tip="${t("Change brush power")}">
        <slider-input id="heightmapBrushPower" data-brush-size min="1" max="10" value="5">
          <div style="width: 3.5em">${t("Power")}:</div>
        </slider-input>
      </div>
    </div>
    <div id="lineSlider" style="display: none">
      <div data-tip="${sentences(t("Change tool power"), t("Shortcut: + to increase; – to decrease"))}">
        <slider-input id="heightmapLinePower" data-brush-size min="-100" max="100" value="30">
          <div style="width: 5.5em">${t("Power")}:</div>
        </slider-input>
      </div>
      <div data-tip="${t("Change line randomness. Zero makes the line as straight as possible")}">
        <slider-input id="heightmapLineRandomness" min="0" max="100" value="30">
          <div style="width: 5.5em">${t("Randomness")}:</div>
        </slider-input>
      </div>
    </div>
    <div id="moveSlider" style="display: none">
      <div data-tip="${t("Rings of cells along the moved area's edge that blend into the ground under them. Zero pastes a hard edge")}">
        <slider-input id="heightmapMoveFeather" min="0" max="5" value="1">
          <div style="width: 3.5em">${t("Feather")}:</div>
        </slider-input>
      </div>
    </div>
    <div data-tip="${t("Restrict brush to specific cell types")}" style="margin-bottom: 0.6em">
      <label for="cellTypeFilter"><i>${t("Cells to change")}:</i></label>
      <select id="cellTypeFilter">
        <option value="all" ${filterState.cellType === "all" ? "selected" : ""}>${t("all cells")}</option>
        <option value="land" ${filterState.cellType === "land" ? "selected" : ""}>${t("only land cells")}</option>
        <option value="water" ${filterState.cellType === "water" ? "selected" : ""}>${t("only water cells")}</option>
      </select>
    </div>
    <div id="modifyButtons">
      <button id="undo" data-tip="${t("Undo the latest action (Ctrl + Z)")}" class="icon-ccw" disabled></button>
      <button id="redo" data-tip="${t("Redo the action (Ctrl + Y)")}" class="icon-cw" disabled></button>
      <button id="rescaleShow" data-tip="${t("Show")}" class="icon-exchange"></button>
      <button id="rescaleCondShow" data-tip="${t("Rescaler: change height if condition is fulfilled")}" class="icon-if"></button>
      <button id="smoothHeights" data-tip="${t("Smooth all heights a bit")}" class="icon-smooth"></button>
      <button id="disruptHeights" data-tip="${t("Disrupt (randomize) heights a bit")}" class="icon-disrupt"></button>
      <button id="brushClear" data-tip="${t("Set height for all cells to 0 (erase the map)")}" class="icon-eraser"></button>
    </div>
    <div id="rescaleSection" style="display: none">
      <button id="rescaleHide" data-tip="${t("Hide")}" class="icon-exchange"></button>
      <input id="rescaler" data-tip="${t("Change height for all cells")}" type="range" min="-10" max="10" step="1" value="0" />
    </div>
    <div
      id="rescaleCondSection"
      data-tip="${t("If height is greater or equal to X and less or equal to Y, then perform an operation Z with operand V")}"
      style="display: none"
    >
      <button id="rescaleCondHide" data-tip="${t("Hide")}" class="icon-if"></button>
      <label>h ≥</label>
      <input id="rescaleLower" value="20" type="number" min="0" max="100" />
      <label>≤</label>
      <input id="rescaleHigher" value="100" type="number" min="1" max="100" />
      <label>⇒</label>
      <select id="conditionSign">
        <option value="multiply" selected>×</option>
        <option value="divide">÷</option>
        <option value="add">+</option>
        <option value="subtract">-</option>
        <option value="exponent">^</option>
      </select>
      <input id="rescaleModifier" type="number" value="0.9" min="0" max="1.5" step="0.01" />
      <button id="rescaleExecute" data-tip="${t("Click to perform an operation")}" class="icon-play-circled2"></button>
    </div>
  </div>`;
  ensureEl("dialogs").insertAdjacentHTML("beforeend", html);
  addBrushesListeners();
}

function closeBrushesPanel(): void {
  exitBrushMode();
  Dialog.destroy("brushesPanel");
}

function addBrushesListeners(): void {
  ensureEl("brushesButtons").addEventListener("click", toggleBrushMode);
  ensureEl("cellTypeFilter").addEventListener("change", cellTypeFilterChange);
  ensureEl("undo").addEventListener("click", () => restoreHistory(edits.n - 1));
  ensureEl("redo").addEventListener("click", () => restoreHistory(edits.n + 1));
  ensureEl("rescaleShow").addEventListener("click", () => {
    ensureEl("modifyButtons").style.display = "none";
    ensureEl("rescaleSection").style.display = "block";
  });
  ensureEl("rescaleHide").addEventListener("click", () => {
    ensureEl("modifyButtons").style.display = "block";
    ensureEl("rescaleSection").style.display = "none";
  });
  ensureEl("rescaler").addEventListener("change", (e: Event) => rescale((e.target as HTMLInputElement).valueAsNumber));
  ensureEl("rescaleCondShow").addEventListener("click", () => {
    ensureEl("modifyButtons").style.display = "none";
    ensureEl("rescaleCondSection").style.display = "block";
  });
  ensureEl("rescaleCondHide").addEventListener("click", () => {
    ensureEl("modifyButtons").style.display = "block";
    ensureEl("rescaleCondSection").style.display = "none";
  });
  ensureEl("rescaleExecute").addEventListener("click", rescaleWithCondition);
  ensureEl("smoothHeights").addEventListener("click", smoothAllHeights);
  ensureEl("disruptHeights").addEventListener("click", disruptAllHeights);
  ensureEl("brushClear").addEventListener("click", startFromScratch);
}

function exitBrushMode(): void {
  const pressed = document.querySelector("#brushesButtons > button.pressed");
  if (pressed) pressed.classList.remove("pressed");

  applyDefaultViewboxEvents();
  select<SVGSVGElement, unknown>("#map").on("dblclick.zoom", null);
  select<SVGElement, unknown>("#viewbox").on("touchmove mousemove", moveCursor);
  select(Layers.get("debug").find()).selectAll("#brushCircle, .lineCircle").remove();
  removeCircle();
  HeightmapMoveTool.stop();

  ensureEl("brushesSliders").style.display = "none";
  ensureEl("lineSlider").style.display = "none";
  ensureEl("moveSlider").style.display = "none";
}

function toggleBrushMode(event: Event): void {
  const button = (event.target as HTMLElement).closest<HTMLElement>("#brushesButtons > button");
  if (!button) return;

  if (button.classList.contains("pressed")) {
    exitBrushMode();
    return;
  }

  exitBrushMode();
  button.classList.add("pressed");
  const radiusRow = ensureEl("heightmapBrushRadius").parentElement;
  if (radiusRow) {
    radiusRow.style.display = button.id === "brushFill" ? "none" : "";
  }

  if (button.id === "brushLine") {
    ensureEl("lineSlider").style.display = "block";
    select<SVGElement, unknown>("#viewbox").style("cursor", "crosshair").on("click", placeLinearFeature);
  } else if (button.id === "brushMove") {
    ensureEl("moveSlider").style.display = "block";
    HeightmapMoveTool.start(heights => {
      grid.cells.h = heights;
      updateHeightmap();
    });
  } else if (button.id === "brushFill") {
    ensureEl("brushesSliders").style.display = "block";
    select<SVGElement, unknown>("#viewbox").style("cursor", "crosshair").on("click", applyFillBrush);
  } else {
    ensureEl("brushesSliders").style.display = "block";
    select<SVGElement, unknown>("#viewbox")
      .style("cursor", "crosshair")
      .call(drag<SVGElement, unknown>().on("start", dragBrush));
  }
}

function placeLinearFeature(this: SVGElement, event: MouseEvent): void {
  const [x, y] = getPointer(event, this);
  const toCell = Grid.findCell(x, y);

  const lineCircle = select(Layers.get("debug").find()).selectAll(".lineCircle");
  if (!lineCircle.size()) {
    // first click: add 1st control point
    select(Layers.get("debug").find())
      .append("line")
      .attr("id", "brushCircle")
      .attr("x1", x)
      .attr("y1", y)
      .attr("x2", x)
      .attr("y2", y);

    select(Layers.get("debug").find())
      .append("circle")
      .attr("data-cell", toCell)
      .attr("class", "lineCircle")
      .attr("cx", x)
      .attr("cy", y)
      .attr("fill", "yellow")
      .attr("stroke", "#333");
    return;
  }

  // second click: execute operation and remove control points
  const fromCell = +lineCircle.attr("data-cell");
  select(Layers.get("debug").find()).selectAll("*").remove();

  const power = ensureEl<HTMLInputElement>("heightmapLinePower").valueAsNumber;
  if (power === 0) {
    toast(t("Power should not be zero"), "error");
    return;
  }

  // map slider 0-100 to halving probability 0-0.5: past 0.5 the ordering stabilizes again, so 0.5 is max meander
  const randomness = ensureEl<HTMLInputElement>("heightmapLineRandomness").valueAsNumber / 200;

  const heights = grid.cells.h;
  const operation =
    power > 0
      ? HeightmapGenerator.addRange.bind(HeightmapGenerator)
      : HeightmapGenerator.addTrough.bind(HeightmapGenerator);
  HeightmapGenerator.setGraph(grid);
  operation("1", String(Math.abs(power)), "", "", fromCell, toCell, randomness);
  const changedHeights = HeightmapGenerator.getHeights()!;

  const cellTypeFilter = ensureEl<HTMLSelectElement>("cellTypeFilter").value;
  const selection: number[] = [];
  for (let i = 0; i < heights.length; i++) {
    if (changedHeights[i] === heights[i]) continue;
    if (cellTypeFilter === "land" && heights[i] < 20) continue;
    if (cellTypeFilter === "water" && heights[i] >= 20) continue;
    heights[i] = minmax(changedHeights[i], cellTypeFilter === "land" ? 20 : 0, cellTypeFilter === "water" ? 19 : 100);
    selection.push(i);
  }

  mockHeightmapSelection(selection);
  updateHistory();
}

function applyFillBrush(this: SVGElement, event: MouseEvent): void {
  const [x, y] = getPointer(event, this);
  const start = Grid.findCell(x, y);
  const startHeight = grid.cells.h[start];
  const isWaterFill = startHeight < 20;
  const MIN_FILL_CELLS = 3;

  const cellTypeFilter = ensureEl<HTMLSelectElement>("cellTypeFilter").value;
  if (cellTypeFilter === "water") {
    toast(t("Fill brush is not available with 'only water cells' filter"), "error");
    return;
  }
  if (cellTypeFilter === "land" && isWaterFill) {
    toast(t("Land filter is active, water areas cannot be filled"), "error");
    return;
  }

  const { selection, reachedBorder } = collectFillSelection(start, isWaterFill, startHeight);
  if (selection.length < MIN_FILL_CELLS) {
    toast(t("No enclosed area found to fill"), "error");
    return;
  }
  if (isWaterFill && reachedBorder) {
    toast(t("Selected water area is open to map border and is not enclosed"), "error");
    return;
  }

  const changed = applyConeToSelection(selection, isWaterFill, startHeight);
  if (!changed.length) return;

  mockHeightmapSelection(changed);
  updateHeightmap();
}

function collectFillSelection(
  start: number,
  isWaterFill: boolean,
  targetHeight: number
): { selection: number[]; reachedBorder: boolean } {
  const { h: heights, c: neighbors, i: cells } = grid.cells;
  const visited = new Uint8Array(cells.length);
  const stack = [start];
  const selection: number[] = [];
  let reachedBorder = false;

  while (stack.length) {
    const cell = stack.pop()!;
    if (visited[cell]) continue;
    visited[cell] = 1;

    const matches = isWaterFill ? heights[cell] < 20 : heights[cell] === targetHeight;
    if (!matches) continue;

    selection.push(cell);
    if (grid.cells.b[cell]) reachedBorder = true;
    neighbors[cell].forEach((next: number) => {
      if (!visited[next]) stack.push(next);
    });
  }

  return { selection, reachedBorder };
}

function applyConeToSelection(selection: number[], isWaterFill: boolean, targetHeight: number): number[] {
  const power = ensureEl<HTMLInputElement>("heightmapBrushPower").valueAsNumber * 10;
  const { h: heights, c: neighbors, i: cells } = grid.cells;
  const inSelection = new Uint8Array(cells.length);
  const edgeDistance = new Uint16Array(cells.length);
  const changed: number[] = [];

  selection.forEach(cell => {
    inSelection[cell] = 1;
  });

  // Multi-source BFS from area edge gives each cell distance from edge.
  const queue: number[] = [];
  let head = 0;
  selection.forEach(cell => {
    const isEdgeCell = neighbors[cell].some((next: number) => !inSelection[next]);
    if (!isEdgeCell) return;
    inSelection[cell] = 2;
    queue.push(cell);
  });

  while (head < queue.length) {
    const cell = queue[head++];
    const nextDistance = edgeDistance[cell] + 1;
    neighbors[cell].forEach((next: number) => {
      if (inSelection[next] !== 1) return;
      inSelection[next] = 2;
      edgeDistance[next] = nextDistance;
      queue.push(next);
    });
  }

  const maxDistance = max(selection, cell => edgeDistance[cell]) || 0;
  const baseHeight = isWaterFill ? 20 : targetHeight;

  selection.forEach(cell => {
    const ratio = maxDistance ? edgeDistance[cell] / maxDistance : 1;
    const rise = Math.max(1, Math.round(power * ratio));
    const nextHeight = minmax(baseHeight + rise, 0, 100);
    if (nextHeight === heights[cell]) return;

    heights[cell] = nextHeight;
    changed.push(cell);
  });

  return changed;
}

function dragBrush(this: SVGElement, event: D3DragEvent<SVGElement, unknown, unknown>): void {
  const r = ensureEl<HTMLInputElement>("heightmapBrushRadius").valueAsNumber;
  const [startX, startY] = getPointer(event, this);
  const start = Grid.findCell(startX, startY); // fixed once per drag: Align replicates this cell's height

  const applyAt = (x: number, y: number) => {
    const inRadius = Grid.findAll(x, y, r);
    let selection = inRadius;
    const cellTypeFilter = ensureEl<HTMLSelectElement>("cellTypeFilter").value;
    if (cellTypeFilter === "land") {
      selection = inRadius.filter((i: number) => grid.cells.h[i] >= 20);
    } else if (cellTypeFilter === "water") {
      selection = inRadius.filter((i: number) => grid.cells.h[i] < 20);
    }
    if (selection?.length) changeHeightForSelection(selection, start);
  };

  const stroke = createBrushStroke(r / 2, applyAt);
  stroke.moveTo(startX, startY); // so a plain click changes height

  event.on("drag", (dragEvent: D3DragEvent<SVGElement, unknown, unknown>) => {
    const [x, y] = getPointer(dragEvent, this);
    moveCircle(x, y, r);
    stroke.moveTo(x, y);
  });
  event.on("end", updateHeightmap);
}

function changeHeightForSelection(selection: number[], start: number): void {
  const power = ensureEl<HTMLInputElement>("heightmapBrushPower").valueAsNumber;

  const interpolate = interpolateRound(power, 1);
  const land = ensureEl<HTMLSelectElement>("cellTypeFilter").value === "land";
  const ocean = ensureEl<HTMLSelectElement>("cellTypeFilter").value === "water";
  const limit = (v: number): number => minmax(v, land ? 20 : 0, ocean ? 19 : 100);
  const heights = grid.cells.h;

  const brush = document.querySelector<HTMLElement>("#brushesButtons > button.pressed")!.id;
  if (brush === "brushRaise") {
    selection.forEach(i => {
      heights[i] = !ocean && heights[i] < 20 ? 20 : limit(heights[i] + power);
    });
  } else if (brush === "brushElevate") {
    selection.forEach((i, d) => {
      heights[i] = limit(heights[i] + interpolate(d / Math.max(selection.length - 1, 1)));
    });
  } else if (brush === "brushLower") {
    selection.forEach(i => {
      heights[i] = limit(heights[i] - power);
    });
  } else if (brush === "brushDepress") {
    selection.forEach((i, d) => {
      heights[i] = limit(heights[i] - interpolate(d / Math.max(selection.length - 1, 1)));
    });
  } else if (brush === "brushAlign") {
    selection.forEach(i => {
      heights[i] = limit(heights[start]);
    });
  } else if (brush === "brushSmooth") {
    selection.forEach(i => {
      heights[i] = rn(
        ((mean(
          grid.cells.c[i]
            .filter((c: number) => (land ? heights[c] >= 20 : ocean ? heights[c] < 20 : true))
            .map((c: number) => heights[c])
        ) ?? 0) +
          heights[i] * (10 - power) +
          0.6) /
          (11 - power),
        1
      );
    });
  } else if (brush === "brushDisrupt") {
    selection.forEach(i => {
      heights[i] = heights[i] < 15 ? heights[i] : limit(heights[i] + power / 1.6 - Math.random() * power);
    });
  }

  mockHeightmapSelection(selection);
}

function cellTypeFilterChange(): void {
  const cellTypeFilter = ensureEl<HTMLSelectElement>("cellTypeFilter");
  if (cellTypeFilter.value === "all" && ensureEl("heightmapEditMode").innerHTML === "keep") {
    toast(t("You cannot change the coastline in 'Keep' edit mode"), "error");
    cellTypeFilter.value = "land";
  }
  filterState.cellType = cellTypeFilter.value as typeof filterState.cellType;
  dialogState.set(dialogId, "filters", filterState);
}

function rescale(v: number): void {
  const land = ensureEl<HTMLSelectElement>("cellTypeFilter").value === "land";
  const ocean = ensureEl<HTMLSelectElement>("cellTypeFilter").value === "water";
  grid.cells.h = grid.cells.h.map((h: number) => {
    if (land && (h < 20 || h + v < 20)) return h;
    if (ocean && h >= 20) return h;
    const newH = lim(h + v);
    return ocean ? Math.min(newH, 19) : newH;
  });
  updateHeightmap();
  ensureEl<HTMLInputElement>("rescaler").value = "0";
}

function rescaleWithCondition(): void {
  const range = `${ensureEl<HTMLInputElement>("rescaleLower").value}-${
    ensureEl<HTMLInputElement>("rescaleHigher").value
  }`;
  const operator = ensureEl<HTMLSelectElement>("conditionSign").value;
  const operand = ensureEl<HTMLInputElement>("rescaleModifier").valueAsNumber;
  if (Number.isNaN(operand)) {
    toast(t("Operand should be a number"), "error");
    return;
  }
  if ((operator === "add" || operator === "subtract") && !Number.isInteger(operand)) {
    toast(t("Operand should be an integer"), "error");
    return;
  }

  HeightmapGenerator.setGraph(grid);

  if (operator === "multiply") HeightmapGenerator.modify(range, 0, operand, 0);
  else if (operator === "divide") {
    HeightmapGenerator.modify(range, 0, 1 / operand, 0);
  } else if (operator === "add") {
    HeightmapGenerator.modify(range, operand, 1, 0);
  } else if (operator === "subtract") {
    HeightmapGenerator.modify(range, -1 * operand, 1, 0);
  } else if (operator === "exponent") {
    HeightmapGenerator.modify(range, 0, 1, operand);
  }

  grid.cells.h = HeightmapGenerator.getHeights()!;
  updateHeightmap();
}

function smoothAllHeights(): void {
  HeightmapGenerator.setGraph(grid);
  HeightmapGenerator.smooth(4, 1.5);
  grid.cells.h = HeightmapGenerator.getHeights()!;
  updateHeightmap();
}

function disruptAllHeights(): void {
  grid.cells.h = grid.cells.h.map((h: number) => (h < 15 ? h : lim(h + 2.5 - Math.random() * 4)));
  updateHeightmap();
}

function startFromScratch(): void {
  const cellTypeFilter = ensureEl<HTMLSelectElement>("cellTypeFilter").value;
  if (cellTypeFilter === "land") {
    toast(t("Not allowed when 'only land cells' filter is set"), "error");
    return;
  }
  if (cellTypeFilter === "water") {
    toast(t("Not allowed when 'only water cells' filter is set"), "error");
    return;
  }
  const someHeights = grid.cells.h.some((h: number) => h);
  if (!someHeights) {
    toast(t("Heightmap is already cleared, please do not click twice if not required"), "error");
    return;
  }

  grid.cells.h = new Uint8Array(grid.cells.i.length);
  select<SVGElement, unknown>("#viewbox").select("#heights").selectAll("*").remove();
  updateHistory();
}

function openTemplateEditor(): void {
  if (findEl("templateEditor")) return;
  renderTemplateEditor();

  Dialog.open("templateEditor", {
    title: t("Template Editor"),
    width: "fit-content",
    position: { my: "right top", at: "right-10 top+10", of: "svg" },
    onClose: closeTemplateEditor
  });
}

function closeTemplateEditor(): void {
  Dialog.destroy("templateEditor");
}

function addStepOnClick(e: Event): void {
  const target = e.target as HTMLElement;
  if (target.tagName !== "BUTTON") return;
  const type = target.dataset.type!;
  ensureEl("templateBody").dataset.changed = "1";
  addStep(type);
}

function addStep(type: string, count?: string, dist?: string, arg4?: string, arg5?: string): void {
  const $body = ensureEl("templateBody");
  $body.insertAdjacentHTML("beforeend", getStepHTML(type, count, dist, arg4, arg5));

  const $elDist = $body.querySelector<HTMLSelectElement>("div:last-child > span > .templateDist");
  if ($elDist) $elDist.addEventListener("change", setRange);

  if (dist && $elDist && $elDist.tagName === "SELECT") {
    for (const option of Array.from($elDist.options)) {
      if (option.value === dist) $elDist.value = dist;
    }
    if ($elDist.value !== dist) {
      const opt = document.createElement("option");
      opt.value = opt.innerHTML = dist;
      $elDist.add(opt);
      $elDist.value = dist;
    }
  }
}

const STEP_LABELS: Record<string, string> = {
  Hill: t("Hill"),
  Pit: t("Pit"),
  Range: t("Range"),
  Trough: t("Trough"),
  Strait: t("Strait"),
  Mask: t("Mask"),
  Invert: t("Invert"),
  Add: t("Add"),
  Multiply: t("Multiply"),
  Smooth: t("Smooth")
};

function getStepHTML(type: string, count?: string, arg3?: string, arg4?: string, arg5?: string): string {
  const Trash = /* html */ `<i class="icon-trash-empty pointer" data-tip="${t("Remove")}"></i>`;
  const Hide = /* html */ `<div class="icon-check" data-tip="${t("Click to skip the step")}"></div>`;
  const Reorder = /* html */ `<i class="icon-resize-vertical" data-tip="${t("Drag to reorder")}"></i>`;
  const common = /* html */ `<div data-type="${type}">${Hide}<div style="width:4em">${STEP_LABELS[type] ?? type}</div>${Trash}${Reorder}`;

  const TempY = /* html */ `<span>y:
      <input class="templateY" data-tip="${t("Placement range percentage along Y axis (minY-maxY)")}" value=${
        arg5 || "20-80"
      } />
    </span>`;

  const TempX = /* html */ `<span>x:
      <input class="templateX" data-tip="${t("Placement range percentage along X axis (minX-maxX)")}" value=${
        arg4 || "15-85"
      } />
    </span>`;

  const Height = /* html */ `<span>h:
      <input class="templateHeight" data-tip="${t("Blob maximum height, use hyphen to get a random number in range")}" value=${
        arg3 || "40-50"
      } />
    </span>`;

  const Count = /* html */ `<span>n:
      <input class="templateCount" data-tip="${t("Blobs to add, use hyphen to get a random number in range")}" value=${
        count || "1-2"
      } />
    </span>`;

  if (type === "Hill" || type === "Pit" || type === "Range" || type === "Trough") {
    return /* html */ `${common}${TempY}${TempX}${Height}${Count}</div>`;
  }

  if (type === "Strait") {
    return /* html */ `${common}
      <span>d:
        <select class="templateDist" data-tip="${t("Strait direction")}">
          <option value="vertical" selected>${t("vertical")}</option>
          <option value="horizontal">${t("horizontal")}</option>
        </select>
      </span>
      <span>w:
        <input class="templateCount" data-tip="${t("Strait width, use hyphen to get a random number in range")}" value=${
          count || "2-7"
        } />
      </span>
    </div>`;
  }

  if (type === "Invert") {
    return /* html */ `${common}
      <span>${t("by")}:
        <select class="templateDist" data-tip="${t("Mirror heightmap along axis")}" style="width: 7.8em">
          <option value="x" selected>x</option>
          <option value="y">y</option>
          <option value="xy">${t("both")}</option>
        </select>
      </span>
      <span>n:
        <input class="templateCount" data-tip="${t("Probability of inversion, range 0-1")}" value=${count || "0.5"} />
      </span>
    </div>`;
  }

  if (type === "Mask") {
    return /* html */ `${common}
      <span>f:
        <input class="templateCount"
          data-tip="${t("Set masking fraction. 1 - full insulation (prevent land on map edges), 2 - half-insulation, etc. Negative number to inverse the effect")}"
          type="number" min=-10 max=10 value=${count || 1} />
      </span>
    </div>`;
  }

  if (type === "Add") {
    return /* html */ `${common}
      <span>${t("to")}:
        <select class="templateDist" data-tip="${t("Change only land or all cells")}">
          <option value="all" selected>${t("all cells")}</option>
          <option value="land">${t("land only")}</option>
          <option value="interval">${t("Interval")}</option>
        </select>
      </span>
      <span>v:
        <input class="templateCount" data-tip="${t("Add value to height of all cells (negative values are allowed)")}"
        type="number" value=${count || -10} min=-100 max=100 step=1 />
      </span>
    </div>`;
  }

  if (type === "Multiply") {
    return /* html */ `${common}
      <span>${t("to")}:
        <select class="templateDist" data-tip="${t("Change only land or all cells")}">
          <option value="all" selected>${t("all cells")}</option>
          <option value="land">${t("land only")}</option>
          <option value="interval">${t("Interval")}</option>
        </select>
      </span>
      <span>v:
        <input class="templateCount" data-tip="${t("Multiply all cells Height by the value")}" type="number"
          value=${count || 1.1} min=0 max=10 step=.1 />
      </span>
    </div>`;
  }

  if (type === "Smooth") {
    return /* html */ `${common}
      <span>f:
        <input class="templateCount" data-tip="${t("Set smooth fraction. 1 - full smooth, 2 - half-smooth, etc.")}"
          type="number" min=1 max=10 step=1 value=${count || 2} />
      </span>
    </div>`;
  }

  return "";
}

function setRange(event: Event): void {
  const target = event.target as HTMLSelectElement;
  if (target.value !== "interval") return;

  Dialog.prompt(
    t("Set a height interval. Avoid space, use hyphen as a separator"),
    {
      default: "17-20"
    },
    v => {
      const opt = document.createElement("option");
      opt.value = opt.innerHTML = String(v);
      target.add(opt);
      target.value = String(v);
    }
  );
}

function selectTemplate(e: Event): void {
  const body = ensureEl("templateBody");
  const steps = body.querySelectorAll("div").length;
  const changed = +body.getAttribute("data-changed")!;
  const template = (e.target as HTMLSelectElement).value;
  if (!steps || !changed) {
    changeTemplate(template);
    return;
  }

  Dialog.message({
    message: t("Are you sure you want to select a different template? All changes will be lost."),
    title: t("Change Template"),
    buttons: [
      {
        label: t("Change"),
        onClick: () => {
          changeTemplate(template);
        }
      },
      { label: t("Cancel") }
    ]
  });
}

function changeTemplate(template: string): void {
  const body = ensureEl("templateBody");
  body.setAttribute("data-changed", "0");
  body.innerHTML = "";

  const templateString = heightmapTemplates[template]?.template;
  if (!templateString) return;

  const steps = templateString.split("\n");
  if (!steps.length) {
    toast(t("Heightmap template: no steps defined"), "error");
    return;
  }

  for (const step of steps) {
    const elements = step.trim().split(" ");
    addStep(elements[0], elements[1], elements[2], elements[3], elements[4]);
  }
}

function executeTemplate(): void {
  const steps = ensureEl("templateBody").querySelectorAll<HTMLElement>("#templateBody > div");
  if (!steps.length) return;

  const currentSeed = ensureEl<HTMLInputElement>("templateSeed").value;
  Math.random = Alea(currentSeed || generateSeed());

  grid.cells.h = new Uint8Array(grid.points.length);
  HeightmapGenerator.setGraph(grid);
  restartHistory();

  for (const step of steps) {
    if (step.style.opacity === "0.5") continue;

    const count = step.querySelector<HTMLInputElement>(".templateCount")?.value || "";
    const height = step.querySelector<HTMLInputElement>(".templateHeight")?.value || "";
    const dist = step.querySelector<HTMLSelectElement>(".templateDist")?.value || "";
    const x = step.querySelector<HTMLInputElement>(".templateX")?.value || "";
    const y = step.querySelector<HTMLInputElement>(".templateY")?.value || "";
    const type = step.dataset.type;

    if (type === "Hill") HeightmapGenerator.addHill(count, height, x, y);
    else if (type === "Pit") HeightmapGenerator.addPit(count, height, x, y);
    else if (type === "Range") HeightmapGenerator.addRange(count, height, x, y);
    else if (type === "Trough") {
      HeightmapGenerator.addTrough(count, height, x, y);
    } else if (type === "Strait") HeightmapGenerator.addStrait(count, dist);
    else if (type === "Mask") HeightmapGenerator.mask(+count);
    else if (type === "Invert") HeightmapGenerator.invert(+count, dist);
    else if (type === "Add") HeightmapGenerator.modify(dist, +count, 1);
    else if (type === "Multiply") HeightmapGenerator.modify(dist, 0, +count);
    else if (type === "Smooth") HeightmapGenerator.smooth(+count);

    grid.cells.h = HeightmapGenerator.getHeights()!;
    updateHistory("noStat"); // update history on every step
  }

  grid.cells.h = HeightmapGenerator.getHeights()!;
  updateStatistics();
  mockHeightmap();
  redrawDerivedViews();
}

function downloadTemplate(): void {
  const body = ensureEl("templateBody");
  body.dataset.changed = "0";
  const steps = body.querySelectorAll<HTMLElement>("#templateBody > div");
  if (!steps.length) return;

  let data = "";
  for (const s of Array.from(steps)) {
    if (s.style.opacity === "0.5") continue;

    const type = s.getAttribute("data-type");
    const count = s.querySelector<HTMLInputElement>(".templateCount")?.value || "0";
    const arg3 =
      s.querySelector<HTMLInputElement>(".templateHeight")?.value ||
      s.querySelector<HTMLSelectElement>(".templateDist")?.value ||
      "0";
    const x = s.querySelector<HTMLInputElement>(".templateX")?.value || "0";
    const y = s.querySelector<HTMLInputElement>(".templateY")?.value || "0";
    data += `${type} ${count} ${arg3} ${x} ${y}\r\n`;
  }

  const name = `template_${Date.now()}.txt`;
  downloadFile(data, name);
}

/** Own the template file input here so repeat opens cannot stack listeners on a shared element */
function pickTemplateFile(): void {
  templateInput ??= createFileInput(".txt");
  templateInput.onchange = () => uploadFile(templateInput!, uploadTemplate);
  templateInput.click();
}

function uploadTemplate(dataLoaded: string): void {
  const steps = dataLoaded.split(/\r?\n/).filter(Boolean);
  if (!steps.length) {
    toast(t("Cannot parse the template, please check the file"), "error");
    return;
  }
  ensureEl("templateBody").innerHTML = "";

  for (const s of steps) {
    const step = s.split(" ");
    if (step.length !== 5) {
      log.error("Cannot parse step, wrong arguments count", s);
      continue;
    }
    addStep(step[0], step[1], step[2], step[3], step[4]);
  }
}

/** Own the image-converter file input here so repeat opens cannot stack listeners on a shared element */
function pickConverterImage(): void {
  converterInput ??= createFileInput("image/*");
  converterInput.onchange = () => loadImage.call(converterInput!);
  converterInput.click();
}

function openImageConverter(): void {
  if (findEl("imageConverter")) return;
  pickConverterImage();
  Dialog.closeAll("#imageConverter");

  renderImageConverter();

  Dialog.open("imageConverter", {
    title: t("Image Converter"),
    maxHeight: viewport.height * 0.8,
    width: "20em",
    position: { my: "right top", at: "right-10 top+10", of: "svg" },
    beforeClose: closeImageConverter
  });

  // create canvas for image
  const canvas = document.createElement("canvas");
  canvas.id = "canvas";
  canvas.width = options.map.graph.width;
  canvas.height = options.map.graph.height;
  document.body.insertBefore(canvas, ensureEl("optionsContainer"));

  setOverlayOpacity(0);
  lockEditTools(true);
  StatusLine.unpin("heightmap");
  toast(t("Image Converter is opened. Upload image and assign height value for each color"), "warn"); // main tip

  // remove all heights
  grid.cells.h = new Uint8Array(grid.cells.i.length);
  select<SVGElement, unknown>("#viewbox").select("#heights").selectAll("*").remove();
  updateHistory();
}

/** Edit tools redraw the heights the converter paints on, so they wait until the conversion ends */
function lockEditTools(locked: boolean): void {
  for (const id of ["customizeTools", "customizeOptions"]) {
    const tools = ensureEl(id);
    tools.inert = locked;
    tools.style.opacity = locked ? "0.5" : "";
  }
  ensureEl("heightmapFinalize").style.display = locked ? "none" : "block";
}

function showPalleteHeight(this: HTMLElement): void {
  const height = +this.getAttribute("data-color")!;
  ensureEl("colorsSelectValue").innerHTML = String(height);
  ensureEl("colorsSelectFriendly").innerHTML = getFriendlyHeight(height);
  const former = ensureEl("imageConverterPalette").querySelector<HTMLElement>(".hoveredColor");
  if (former) former.className = "";
  this.className = "hoveredColor";
}

function loadImage(this: HTMLInputElement): void {
  const file = this.files![0];
  this.value = ""; // reset input value to get triggered if the file is re-uploaded
  const reader = new FileReader();

  const img = new Image();
  img.onload = async () => {
    const placed = await placeImage(img);
    if (!findEl("imageConverter")) return; // the conversion ended meanwhile
    const current = findEl("imageToConvert");
    if (!placed) {
      if (!current) cancelConversion(); // cancelling the first upload cancels the conversion
      return;
    }

    placed.id = "imageToConvert";
    placed.style.display = "none";
    if (current) current.replaceWith(placed);
    else document.body.appendChild(placed);
    redrawTracedImage();
    heightsFromImage(+ensureEl<HTMLInputElement>("convertColors").value);
    resetZoom();
  };

  reader.onloadend = () => {
    img.src = reader.result as string;
  };
  reader.readAsDataURL(file);
}

function heightsFromImage(count: number): void {
  const sourceImage = findEl<HTMLCanvasElement>("imageToConvert");
  if (!sourceImage) return;
  const sampleCanvas = document.createElement("canvas");
  sampleCanvas.width = grid.cellsX;
  sampleCanvas.height = grid.cellsY;
  sampleCanvas.getContext("2d")!.drawImage(sourceImage, 0, 0, grid.cellsX, grid.cellsY);

  const q = new RgbQuant({ colors: count });
  q.sample(sampleCanvas);
  const data = q.reduce(sampleCanvas);
  const pallete = q.palette(true);

  select<SVGElement, unknown>("#viewbox").select("#heights").selectAll("*").remove();
  select("#imageConverter").selectAll("div.color-div").remove();
  ensureEl("colorsSelect").style.display = "block";
  ensureEl("colorsUnassigned").style.display = "block";
  ensureEl("colorsAssigned").style.display = "none";
  sampleCanvas.remove(); // no need to keep

  select<SVGElement, unknown>("#viewbox")
    .select("#heights")
    .selectAll<SVGPolygonElement, number>("polygon")
    .data<number>(Array.from(grid.cells.i))
    .join("polygon")
    .attr("points", (d: number) => String(Grid.getPolygon(d)))
    .attr("id", (d: number) => `cell${d}`)
    .attr("fill", (d: number) => `rgb(${data[d * 4]}, ${data[d * 4 + 1]}, ${data[d * 4 + 2]})`)
    .on("click", mapClicked);

  const colors: string[] = pallete.map((p: number[]) => `rgb(${p[0]}, ${p[1]}, ${p[2]})`);
  select("#colorsUnassignedContainer")
    .selectAll<HTMLDivElement, string>("div")
    .data(colors)
    .enter()
    .append("div")
    .attr("data-color", (i: string) => i)
    .style("background-color", (i: string) => i)
    .attr("class", "color-div")
    .on("click", colorClicked);

  ensureEl("colorsUnassignedNumber").innerHTML = String(colors.length);
}

function mapClicked(this: SVGElement): void {
  const fill = this.getAttribute("fill");
  const palleteColor = ensureEl("imageConverter").querySelector<HTMLElement>(`div[data-color="${fill}"]`);
  palleteColor?.click();
}

function colorClicked(this: HTMLElement): void {
  select<SVGElement, unknown>("#viewbox").select("#heights").selectAll(".selectedCell").attr("class", null);
  const unselect = this.classList.contains("selectedColor");

  const selectedColor = ensureEl("imageConverter").querySelector("div.selectedColor");
  if (selectedColor) selectedColor.classList.remove("selectedColor");
  const hoveredColor = ensureEl("imageConverterPalette").querySelector("div.hoveredColor");
  if (hoveredColor) hoveredColor.classList.remove("hoveredColor");
  ensureEl("colorsSelectValue").innerHTML = ensureEl("colorsSelectFriendly").innerHTML = "0";

  if (unselect) return;
  this.classList.add("selectedColor");

  if (this.dataset.height) {
    const height = +this.dataset.height;
    ensureEl("imageConverterPalette").querySelector(`div[data-color="${height}"]`)?.classList.add("hoveredColor");
    ensureEl("colorsSelectValue").innerHTML = String(height);
    ensureEl("colorsSelectFriendly").innerHTML = getFriendlyHeight(height);
  }

  const clr = this.getAttribute("data-color");
  select<SVGElement, unknown>("#viewbox")
    .select("#heights")
    .selectAll("polygon.selectedCell")
    .classed("selectedCell", false);
  select<SVGElement, unknown>("#viewbox")
    .select("#heights")
    .selectAll(`polygon[fill='${clr}']`)
    .classed("selectedCell", true);
}

function assignHeight(this: HTMLElement): void {
  const height = +this.dataset.color!;
  const rgb = heightColor(1 - (height < 20 ? height - 5 : height) / 100);
  const selectedColor = ensureEl("imageConverter").querySelector<HTMLElement>("div.selectedColor")!;
  selectedColor.style.backgroundColor = rgb;
  selectedColor.setAttribute("data-color", rgb);
  selectedColor.setAttribute("data-height", String(height));

  select<SVGElement, unknown>("#viewbox")
    .select("#heights")
    .selectAll<SVGElement, unknown>(".selectedCell")
    .each(function () {
      this.setAttribute("fill", rgb);
      this.setAttribute("data-height", String(height));
    });

  if ((selectedColor.parentNode as HTMLElement).id === "colorsUnassignedContainer") {
    ensureEl("colorsAssignedContainer").appendChild(selectedColor);
    ensureEl("colorsAssigned").style.display = "block";

    ensureEl("colorsUnassignedNumber").innerHTML = String(ensureEl("colorsUnassignedContainer").childElementCount - 2);
    ensureEl("colorsAssignedNumber").innerHTML = String(ensureEl("colorsAssignedContainer").childElementCount - 2);
  }
}

// auto assign color based on luminosity or hue
function autoAssing(type: string): void {
  const colorsUnassignedContainer = ensureEl("colorsUnassignedContainer");
  let unassigned = colorsUnassignedContainer.querySelectorAll<HTMLElement>("div");
  if (!unassigned.length) {
    heightsFromImage(+ensureEl<HTMLInputElement>("convertColors").value);
    unassigned = colorsUnassignedContainer.querySelectorAll<HTMLElement>("div");
    if (!unassigned.length) {
      toast(t("No unassigned colors. Please load an image and click the button again"), "error");
      return;
    }
  }

  const getHeightByHue = (clr: string): number => {
    let hue = hsl(clr).h;
    if (hue > 300) hue -= 360;
    if (hue > 170) return (Math.abs(hue - 250) / 3) | 0; // water
    return (Math.abs(hue - 250 + 20) / 3) | 0; // land
  };

  const getHeightByLum = (clr: string): number => {
    const lum = lab(clr).l;
    if (lum < 13) return ((lum / 13) * 20) | 0; // water
    return lum | 0; // land
  };

  const scheme = range(101).map(i => getColor(i));
  const hues = scheme.map(rgb => hsl(rgb).h | 0);
  const getHeightByScheme = (clr: string): number => {
    const height = scheme.indexOf(clr);
    if (height !== -1) return height; // exact match
    const hue = hsl(clr).h;
    const closest = hues.reduce((prev, curr) => (Math.abs(curr - hue) < Math.abs(prev - hue) ? curr : prev));
    return hues.indexOf(closest);
  };

  const assinged: boolean[] = []; // store assigned heights
  const colorsAssignedContainer = ensureEl("colorsAssignedContainer");
  unassigned.forEach(el => {
    const clr = el.dataset.color!;
    const height = type === "hue" ? getHeightByHue(clr) : type === "lum" ? getHeightByLum(clr) : getHeightByScheme(clr);
    const colorTo = heightColor(1 - (height < 20 ? (height - 5) / 100 : height / 100));
    select<SVGElement, unknown>("#viewbox")
      .select("#heights")
      .selectAll(`polygon[fill='${clr}']`)
      .attr("fill", colorTo)
      .attr("data-height", height);

    if (assinged[height]) {
      el.remove();
      return;
    } // if color is already added, remove it
    el.style.backgroundColor = el.dataset.color = colorTo;
    el.dataset.height = String(height);
    colorsAssignedContainer.appendChild(el);
    assinged[height] = true;
  });

  // sort assigned colors by height
  Array.from(colorsAssignedContainer.children)
    .sort((a, b) => +(a as HTMLElement).dataset.height! - +(b as HTMLElement).dataset.height!)
    .forEach(line => {
      colorsAssignedContainer.appendChild(line);
    });

  ensureEl("colorsAssigned").style.display = "block";
  ensureEl("colorsUnassigned").style.display = "none";
  ensureEl("colorsAssignedNumber").innerHTML = String(colorsAssignedContainer.childElementCount - 2);
}

function setConvertColorsNumber(): void {
  Dialog.prompt(
    `${t("Set maximum number of colors")}<br>${t("An actual number is usually lower and depends on color scheme")}`,
    {
      default: +ensureEl<HTMLInputElement>("convertColors").value,
      step: 1,
      min: 3,
      max: 255
    },
    number => {
      ensureEl<HTMLInputElement>("convertColors").value = String(number);
      heightsFromImage(+number);
    }
  );
}

function setOverlayOpacity(v: number): void {
  ensureEl<HTMLInputElement>("convertOverlay").value = ensureEl<HTMLInputElement>("convertOverlayNumber").value =
    String(v);
  ensureEl("canvas").style.opacity = String(v);
  redrawTracedImage();
}

function applyConversion(): void {
  if (ensureEl("colorsAssignedContainer").childElementCount < 3) {
    toast(t("Please assign colors to heights first"), "error");
    return;
  }

  select<SVGElement, unknown>("#viewbox")
    .select("#heights")
    .selectAll<SVGElement, unknown>("polygon")
    .each(function () {
      const height = +(this.dataset.height ?? "0") || 0;
      const i = +this.id.slice(4);
      grid.cells.h[i] = height;
    });

  select<SVGElement, unknown>("#viewbox").select("#heights").selectAll("polygon").remove();
  updateHeightmap();
  restoreImageConverterState();
}

function cancelConversion(): void {
  restoreImageConverterState();
  select<SVGElement, unknown>("#viewbox").select("#heights").selectAll("polygon").remove();
  restoreHistory(edits.n - 1);
}

function restoreImageConverterState(): void {
  findEl("canvas")?.remove();
  findEl("imageToConvert")?.remove();
  lockEditTools(false);

  select("#imageConverter").selectAll("div.color-div").remove();
  ensureEl("colorsAssigned").style.display = "none";
  ensureEl("colorsUnassigned").style.display = "none";
  ensureEl("colorsSelectValue").innerHTML = ensureEl("colorsSelectFriendly").innerHTML = "0";
  select<SVGElement, unknown>("#viewbox").style("cursor", "default").on(".drag", null);
  pinModeHint();
  Dialog.destroy("imageConverter");
  openBrushesPanel();
}

/** Ask how to leave the converter instead of closing it */
function closeImageConverter(): boolean {
  Dialog.message({
    message: t(
      "Are you sure you want to close the Image Converter? Click “Cancel” to keep editing. Click “Complete” to apply the conversion and close the tool. Click “Close” to discard the conversion and restore the previous heightmap."
    ),
    title: t("Close Image Converter"),
    buttons: [
      { label: t("Cancel") },
      {
        label: t("Complete"),
        onClick: () => {
          applyConversion();
        }
      },
      {
        label: t("Close"),
        onClick: () => {
          restoreImageConverterState();
          select<SVGElement, unknown>("#viewbox").select("#heights").selectAll("polygon").remove();
          restoreHistory(edits.n - 1);
        }
      }
    ]
  });
  return false;
}

function toggleHeightmapPreview(): void {
  const existing = findEl("preview");
  if (existing) {
    existing.remove();
    return;
  }
  ensureEl("optionsContainer").insertAdjacentHTML(
    "beforebegin",
    `<canvas id="preview" style="position: absolute; bottom: 1em; left: 1em; cursor: pointer"></canvas>`
  );
  const preview = ensureEl<HTMLCanvasElement>("preview");
  const raster = Grid.getRaster();
  preview.width = raster.width;
  preview.height = raster.height;
  preview.dataset.tip = t("Heightmap preview. Click to download a screen-sized image");
  preview.addEventListener("click", downloadPreview);
  drawHeightmapPreview();
}

function drawHeightmapPreview(): void {
  const ctx = ensureEl<HTMLCanvasElement>("preview").getContext("2d")!;
  const raster = Grid.getRaster();
  const imageData = ctx.createImageData(raster.width, raster.height);

  Grid.rasterize(grid.cells.h, raster).forEach((height: number, i: number) => {
    const h = height < 20 ? Math.max(height / 1.5, 0) : height;
    const v = (h / 100) * 255;

    const n = i * 4;
    imageData.data[n] = v;
    imageData.data[n + 1] = v;
    imageData.data[n + 2] = v;
    imageData.data[n + 3] = 255;
  });

  ctx.putImageData(imageData, 0, 0);
}

function downloadPreview(): void {
  const preview = ensureEl<HTMLCanvasElement>("preview");
  const dataURL = preview.toDataURL("image/png");

  const img = new Image();
  img.src = dataURL;

  img.onload = () => {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d")!;
    canvas.width = options.map.graph.width;
    canvas.height = options.map.graph.height;
    document.body.insertBefore(canvas, ensureEl("optionsContainer"));
    ctx.drawImage(img, 0, 0, options.map.graph.width, options.map.graph.height);
    const imgBig = canvas.toDataURL("image/png");
    const link = document.createElement("a");
    link.download = `${getFileName("Heightmap")}.png`;
    link.href = imgBig;
    link.click();
    canvas.remove();
  };
}

export const HeightmapEditor = { open, redrawDrainage };
