// The Tectonics section of the Select Heightmap dialog: a plates preview, a heights preview and the settings
import { Grid } from "@/model/graph/grid-generator";
import type { MapData, TectonicSettings } from "@/model/options/options-schema";
import { findMiddles } from "@/model/physical/tectonics/plate-borders";
import type { Plate, TectonicLayout } from "@/model/physical/tectonics/plates";
import { TECTONICS_ID, Tectonics } from "@/model/physical/tectonics/tectonics";
import { drawTectonicPlates, PLATE_BORDERS } from "@/renderers/tectonic-plates";
import type { GridGraph } from "@/types/grid-graph";
import { checkbox } from "@/ui/elements/checkbox";
import "@/ui/elements/slider-input";
import { debounce } from "@/utils/common-utils";
import { t } from "@/utils/i18n";
import { ensureEl, findEl } from "@/utils/node-utils";
import { minmax, rn } from "@/utils/number-utils";
import { addPlateDragging, type EditableView } from "./plate-dragging";

type NumericSetting = "land" | "plates" | "mountains" | "age" | "continental" | "roughness";

interface Slider {
  label: string;
  tip: string;
  min: number;
  max: number;
  scale: number; // shown value to the stored one
}

const SLIDERS: Record<NumericSetting, Slider> = {
  land: { label: t("Land"), tip: t("Share of the map to be land, %"), min: 5, max: 70, scale: 100 },
  plates: { label: t("Plates"), tip: t("Number of tectonic plates"), min: 3, max: 20, scale: 1 },
  mountains: { label: t("Mountains"), tip: t("Height of mountains, %"), min: 0, max: 200, scale: 100 },
  age: { label: t("Age"), tip: t("Old land is worn down by rivers, %"), min: 0, max: 100, scale: 100 },
  continental: {
    label: t("Continental plates"),
    tip: t("Share of plates that carry land, %"),
    min: 5,
    max: 100,
    scale: 100
  },
  roughness: {
    label: t("Border roughness"),
    tip: t("How winding the plate borders are, %"),
    min: 0,
    max: 100,
    scale: 100
  }
};

const LAYOUTS: Record<TectonicLayout | "auto", string> = {
  auto: t("Random"),
  scattered: t("Scattered"),
  gathered: t("Gathered"),
  ring: t("Around a sea"),
  sides: t("On two sides"),
  free: t("Anywhere")
};

const EDGES: Record<TectonicSettings["edges"], string> = {
  auto: t("Random"),
  closed: t("Never"),
  open: t("Often")
};

const REDRAW_DELAY = 150;
const DRAFT_POINTS = 2500; // cells of the graph a dragged world is drawn on, for it to keep up with the pointer
const PLATE_SETTINGS = ["plates", "continental", "layout"]; // what rolls the plates: plates placed by hand go

type SettingKey = Exclude<keyof TectonicSettings, "customPlates">;
type Size = Pick<MapData["graph"], "width" | "height">;

let settings: TectonicSettings;
let isRandom = true;
let shown: (EditableView & { seed: string }) | null = null; // on the plates preview, as last drawn in full
let draftGraph: GridGraph | null = null;

function getHtml(seed: string): string {
  isRandom = !options.generation.tectonics;
  settings = structuredClone(options.generation.tectonics) ?? Tectonics.rollSettings(seed);

  const sliders = Object.entries(SLIDERS)
    .map(
      ([key, { label, tip, min, max }]) => /* html */ `<label data-tip="${tip}">
        <span>${label}</span>
        <slider-input data-setting="${key}" min="${min}" max="${max}"></slider-input>
      </label>`
    )
    .join("");
  const select = (key: string, label: string, tip: string, values: Record<string, string>) => /* html */ `
    <label data-tip="${tip}">
      <span>${label}</span>
      <select data-setting="${key}">
        ${Object.entries(values)
          .map(([value, name]) => `<option value="${value}">${name}</option>`)
          .join("")}
      </select>
    </label>`;
  const legend = (border: keyof typeof PLATE_BORDERS, label: string) =>
    `<span><i style="background: rgb(${PLATE_BORDERS[border]})"></i>${label}</span>`;

  return /* html */ `<section data-tip="${t("Raise the land by moving tectonic plates – every map is different")}">
    <style>
      .heightmap-selection article.tectonics {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 23em;
        gap: 4px 8px;
        background: none;
        filter: none;
      }
      .tectonics > canvas,
      .tectonics > img {
        width: 100%;
        aspect-ratio: var(--preview-aspect-ratio);
        border-radius: 8px;
        box-shadow: 1px 1px 4px #999;
      }
      #tectonicsPlates { touch-action: none; }
      .heightmap-selection article.tectonics > .tectonics_legend {
        grid-row: 2;
        justify-content: start;
        gap: 1em;
        white-space: nowrap;
      }
      .tectonics_legend i {
        display: inline-block;
        width: 1.2em;
        height: 3px;
        margin-right: 4px;
        border-radius: 2px;
        vertical-align: middle;
      }
      .heightmap-selection article.tectonics > .tectonics_settings {
        grid-column: 3;
        grid-row: 1;
        display: grid;
        place-content: space-between stretch;
        max-height: 26em;
        padding: 0 2px 0 6px;
        cursor: default;
      }
      .tectonics_settings > * {
        display: grid;
        grid-template-columns: 9.5em minmax(0, 1fr);
        align-items: center;
        min-height: 1.7em;
      }
      .tectonics_settings > div { grid-template-columns: 1fr auto; }
      .tectonics_settings input[type="range"] {
        flex: 1;
        min-width: 0;
        margin: 0;
      }
      .tectonics_settings input[type="number"] {
        width: 2em;
        padding: 0;
        border: none;
        background: none;
        box-shadow: none;
        text-align: right;
        appearance: textfield;
      }
      .tectonics_settings input[type="number"]::-webkit-inner-spin-button { display: none; }
      .tectonics_settings select { width: 100%; }

      @media (max-width: 1100px) {
        .heightmap-selection article.tectonics { grid-template-columns: 1fr 1fr; }
        .heightmap-selection article.tectonics > .tectonics_legend { grid-column: 1 / -1; }
        .heightmap-selection article.tectonics > .tectonics_settings {
          grid-column: 1 / -1;
          grid-row: 3;
          row-gap: 4px;
          padding: 0 1px;
        }
      }
    </style>
    <header><h1>${t("Tectonics")}</h1></header>
    <article data-id="${TECTONICS_ID}" data-seed="${seed}" class="tectonics">
      <canvas id="tectonicsPlates" data-tip="${t("Drag a plate to move it, drag an arrow tip to change its drift")}"></canvas>
      <img id="tectonicsHeights" alt="${t("Tectonics")}" />
      <div class="tectonics_settings">
        <div>
          <span>${checkbox("tectonicsRandom", t("Random settings"), "", `data-tip="${t("Every new map gets its own settings. Uncheck to use the ones below")}"`)}</span>
          <span data-tip="${t("Regenerate preview")}" class="icon-cw regeneratePreview"></span>
        </div>
        ${sliders}
        ${select("layout", t("Layout"), t("How continents are placed on the map"), LAYOUTS)}
        ${select("edges", t("Land at map edges"), t("Whether land can continue beyond the map"), EDGES)}
      </div>
      <div class="tectonics_legend">
        ${legend("colliding", t("Colliding"))} ${legend("parting", t("Parting"))} ${legend("sliding", t("Sliding"))}
        <span id="tectonicsResetPlates" data-tip="${t("Return the plates you moved")}" class="icon-ccw pointer" hidden></span>
      </div>
    </article>
  </section>`;
}

/** `redraw` draws the section again, with the settings as they are now */
function addListeners(redraw: () => void): void {
  syncInputs();
  const redrawSoon = debounce(() => findEl("tectonicsPlates") && redraw(), REDRAW_DELAY);

  ensureEl("tectonicsRandom").addEventListener("change", event => {
    isRandom = (event.target as HTMLInputElement).checked;
    redraw();
  });
  ensureEl("tectonicsResetPlates").addEventListener("click", () => {
    delete settings.customPlates;
    redraw();
  });
  addPlateDragging(ensureEl<HTMLCanvasElement>("tectonicsPlates"), () => shown, drawDraft, redraw);

  const section = ensureEl("tectonicsPlates").closest("article")!;
  section.addEventListener("input", event => {
    const input = (event.target as HTMLElement).closest<HTMLInputElement>("[data-setting]");
    if (!input || event.target !== input) return; // a slider reports for the inputs inside it
    const key = input.dataset.setting as SettingKey;
    const slider = SLIDERS[key as NumericSetting];
    const value = slider ? minmax(Number(input.value), slider.min, slider.max) / slider.scale : input.value;
    Object.assign(settings, { [key]: value });
    if (PLATE_SETTINGS.includes(key)) delete settings.customPlates;
    keepSettings();
    redrawSoon();
  });
}

/** settings touched by hand are used as they are */
function keepSettings(): void {
  isRandom = false;
  ensureEl<HTMLInputElement>("tectonicsRandom").checked = false;
}

function syncInputs(): void {
  ensureEl<HTMLInputElement>("tectonicsRandom").checked = isRandom;
  const section = ensureEl("tectonicsPlates").closest("article")!;
  for (const input of section.querySelectorAll<HTMLInputElement>("[data-setting]")) {
    const key = input.dataset.setting as SettingKey;
    const value = settings[key];
    input.value = typeof value === "number" ? String(rn(value * SLIDERS[key as NumericSetting].scale)) : value;
  }
}

/** build the world of the seed and show it; `getPreview` turns its heights into an image */
function draw(
  graph: GridGraph,
  size: Size,
  seed: string,
  getPreview: (heights: Uint8Array, width?: number) => string
): void {
  if (isRandom) {
    settings = Tectonics.rollSettings(seed);
    syncInputs();
  }
  shown = { ...buildView(graph, size, seed), seed };
  drawTectonicPlates(ensureEl<HTMLCanvasElement>("tectonicsPlates"), shown);

  const preview = ensureEl("tectonicsHeights");
  const width = Math.round(preview.clientWidth * (window.devicePixelRatio || 1));
  preview.setAttribute("src", getPreview(shown.heights, width || undefined));
  ensureEl("tectonicsResetPlates").hidden = !settings.customPlates;
}

function buildView(graph: GridGraph, size: Size, seed: string): EditableView {
  const world = Tectonics.generate(graph, seed, settings, size);
  return { ...world, graph, size, middles: findMiddles(graph, world.plateOf, world.plates.length) };
}

/** the plates preview alone, on a coarse graph: what a drag shows until the plate is dropped */
function drawDraft(plates: Plate[]): void {
  if (!shown) return;
  settings.customPlates = plates;
  keepSettings();

  const { graph, size, seed } = shown;
  if (graph.points.length > DRAFT_POINTS) {
    draftGraph ??= Grid.generate(seed, { ...size, points: DRAFT_POINTS, sampling: "square", jitter: 0.9 });
  }
  drawTectonicPlates(ensureEl<HTMLCanvasElement>("tectonicsPlates"), buildView(draftGraph ?? graph, size, seed), 1);
}

function clear(): void {
  shown = draftGraph = null;
}

/** the settings to generate the next map with, null for random ones */
function getSettings(): TectonicSettings | null {
  return isRandom ? null : structuredClone(settings);
}

export const TectonicsSection = { getHtml, addListeners, draw, getSettings, clear };
