import Alea from "alea";
import { Controllers } from "@/controllers";
import { getPointsNumber } from "@/data/graph-density";
import { heightmapTemplates } from "@/data/heightmap-templates";
import { HEIGHTMAP_SCHEME_LABELS } from "@/data/id-labels";
import { precreatedHeightmaps } from "@/data/precreated-heightmaps";
import { Grid } from "@/model/graph/grid-generator";
import { Options } from "@/model/options/options-model";
import { Pins } from "@/model/options/pins";
import { HeightmapGenerator } from "@/model/physical/heightmap-generator";
import { TECTONICS_ID } from "@/model/physical/tectonics/tectonics";
import { drawHeights } from "@/renderers/layers/heightmap/draw-heightmap";
import { HeightmapColorSchemes } from "@/renderers/layers/heightmap/heightmap-color-schemes";
import type { GridGraph } from "@/types/grid-graph";
import { App } from "@/ui/app-commands";
import { Dialog } from "@/ui/dialog/dialog";
import { checkbox } from "@/ui/elements/checkbox";
import { sentences, t } from "@/utils/i18n";
import { ensureEl, findEl } from "@/utils/node-utils";
import { generateSeed } from "@/utils/probability-utils";
import { TectonicsSection } from "./heightmap/tectonics-section";

const initialSeed = generateSeed();
type GraphConfig = ReturnType<typeof getGraphConfig>;
let graphConfig: GraphConfig | null = null;
let graph: GridGraph | null = null;

function open(): void {
  Dialog.closeAll(".stable");
  graphConfig = getGraphConfig();
  graph = getGraph();
  appendStyleSheet();
  insertHtml();
  addListeners();

  setSelected(options.generation.template);
  ensureEl("heightmapSelection").style.setProperty(
    "--preview-aspect-ratio",
    `${graphConfig.width}/${graphConfig.height}`
  );

  Dialog.open("heightmapSelection", {
    title: t("Select Heightmap"),
    position: { my: "center", at: "center", of: "svg" },
    onClose: onClose,
    buttons: [
      {
        label: t("Cancel"),
        onClick: () => {
          Dialog.close("heightmapSelection");
        }
      },
      {
        label: t("Select"),
        onClick: () => {
          const id = getSelected();
          if (!id) return;
          applySelection(id);
          Dialog.close("heightmapSelection");
        }
      },
      {
        label: t("New Map"),
        onClick: () => {
          const id = getSelected();
          if (!id) return;
          applySelection(id);
          const seed = getSeed();
          const previewGraph = graph;
          const previewConfig = graphConfig;
          Dialog.close("heightmapSelection"); // closing destroys the dialog, and a regeneration closes every dialog
          if (previewGraph && previewConfig) App.regeneratePrompt({ seed, graph: previewGraph, ...previewConfig });
        }
      }
    ]
  });
  redrawAll(); // the previews are drawn at their size on screen
}

function applySelection(id: string): void {
  Options.set(o => Object.assign(o.generation, { template: id, tectonics: TectonicsSection.getSettings() }));
  App.syncOptionInputs();
  Pins.set("template", options.generation.template);
}

function onClose(): void {
  Dialog.destroy("heightmapSelection");
  findEl("heightmapSelectionStyle")?.remove();
  graph = null;
  graphConfig = null;
  TectonicsSection.clear();
  HeightmapGenerator.clearData(); // the generator pins the preview graph it last measured
}

function appendStyleSheet(): void {
  if (findEl("heightmapSelectionStyle")) return;
  const style = document.createElement("style");
  style.id = "heightmapSelectionStyle";
  style.textContent = /* css */ `
    div.dialog > div.heightmap-selection {
      width: 70vw;
      height: 70vh;
    }

    .heightmap-selection_container {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
      grid-gap: 6px;
    }

    @media (max-width: 600px) {
      .heightmap-selection_container {
        grid-template-columns: repeat(auto-fill, minmax(80px, 1fr));
        grid-gap: 4px;
      }
    }

    @media (min-width: 2000px) {
      .heightmap-selection_container {
        grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
        grid-gap: 8px;
      }
    }

    .heightmap-selection_options {
      display: grid;
      grid-template-columns: 2fr 1fr;
    }

    .heightmap-selection_options > div:first-child {
      display: grid;
      grid-template-columns: 1fr 1fr 1fr;
      align-items: center;
      justify-self: start;
      justify-items: start;
    }

    @media (max-width: 600px) {
      .heightmap-selection_options {
        grid-template-columns: 3fr 1fr;
      }

      .heightmap-selection_options > div:first-child {
        display: block;
      }
    }

    .heightmap-selection_options > div:last-child {
      justify-self: end;
    }

    .heightmap-selection article {
      padding: 4px;
      border-radius: 8px;
      transition: all 0.1s ease-in-out;
      filter: drop-shadow(1px 1px 4px #999);
    }

    .heightmap-selection article:hover {
      background-color: #ddd;
      filter: drop-shadow(1px 1px 8px #999);
      cursor: pointer;
    }

    .heightmap-selection article.selected {
      background-color: #ccc;
      outline: 1px solid var(--dark-solid);
      filter: drop-shadow(1px 1px 8px #999);
    }

    .heightmap-selection article > div {
      display: flex;
      justify-content: space-between;
      padding: 2px 1px;
    }

    .heightmap-selection article > img {
      width: 100%;
      aspect-ratio: var(--preview-aspect-ratio);
      border-radius: 8px;
      object-fit: fill;
    }

    .heightmap-selection article .regeneratePreview {
      outline: 1px solid #bbb;
      padding: 1px 3px;
      border-radius: 4px;
      transition: all 0.1s ease-in-out;
    }

    .heightmap-selection article .regeneratePreview:hover {
      outline: 1px solid #666;
    }

    .heightmap-selection article .regeneratePreview:active {
      outline: 1px solid #333;
      color: #000;
      transform: rotate(45deg);
    }
  `;

  document.head.appendChild(style);
}

function insertHtml(): void {
  Dialog.destroy("heightmapSelection");
  const previewGraph = graph;
  const previewConfig = graphConfig;
  if (!previewGraph || !previewConfig) return;

  const heightmapColorSchemeOptions = HeightmapColorSchemes.names()
    .map(scheme => `<option value="${scheme}">${HEIGHTMAP_SCHEME_LABELS[scheme] ?? scheme}</option>`)
    .join("");

  const heightmapSelectionHtml = /* html */ `<div id="heightmapSelection" class="dialog stable">
    <div class="heightmap-selection">
      ${TectonicsSection.getHtml(initialSeed)}
      <section data-tip="${t("Select heightmap template – template provides unique, but similar-looking maps on generation")}">
        <header><h1>${t("Heightmap templates")}</h1></header>
        <div class="heightmap-selection_container"></div>
      </section>
      <section data-tip="${t("Select precreated heightmap – it will be the same for each map")}">
        <header><h1>${t("Precreated heightmaps")}</h1></header>
        <div class="heightmap-selection_container"></div>
      </section>
      <section>
        <header><h1>${t("Options")}</h1></header>
        <div class="heightmap-selection_options">
          <div>
            <label data-tip="${t("Rerender all preview images")}" class="checkbox-label" id="heightmapSelectionRedrawPreview">
              <i class="icon-cw"></i>
              ${t("Redraw preview")}
            </label>
            <div>
              ${checkbox("heightmapSelectionRenderOcean", t("Render ocean heights"), "", `data-tip="${t("Draw heights of water cells")}"`)}
            </div>
            <div data-tip="${t("Color scheme used for heightmap preview")}">
              ${t("Color scheme")}
              <select id="heightmapSelectionColorScheme">${heightmapColorSchemeOptions}</select>
            </div>
          </div>
          <div>
            <button data-tip="${t("Template Editor")}" data-tool="templateEditor" id="heightmapSelectionEditTemplates">${t("Edit Templates")}</button>
            <button data-tip="${t("Image Converter")}" data-tool="imageConverter" id="heightmapSelectionImportHeightmap">${t("Import Heightmap")}</button>
          </div>
        </div>
      </section>
    </div>
  </div>`;

  ensureEl("dialogs").insertAdjacentHTML("beforeend", heightmapSelectionHtml);

  const sections = document.getElementsByClassName("heightmap-selection_container");

  sections[0].innerHTML = Object.keys(heightmapTemplates)
    .filter(key => key !== TECTONICS_ID) // has its own section
    .map(key => {
      const name = heightmapTemplates[key].name;
      Math.random = Alea(initialSeed);
      const heights = HeightmapGenerator.fromTemplate(previewGraph, key, previewConfig);

      return /* html */ `<article data-id="${key}" data-seed="${initialSeed}">
        <img src="${getHeightmapPreview(heights)}" alt="${name}" />
        <div>
          ${name}
          <span data-tip="${t("Regenerate preview")}" class="icon-cw regeneratePreview"></span>
        </div>
      </article>`;
    })
    .join("");

  sections[1].innerHTML = Object.keys(precreatedHeightmaps)
    .map(key => {
      const name = precreatedHeightmaps[key].name;
      drawPrecreatedHeightmap(key);

      return /* html */ `<article data-id="${key}" data-seed="${initialSeed}">
        <img alt="${name}" />
        <div>${name}</div>
      </article>`;
    })
    .join("");
}

function addListeners(): void {
  ensureEl("heightmapSelection").addEventListener("click", event => {
    const target = (event as MouseEvent).target as HTMLElement;
    const article = target.closest<HTMLElement>("#heightmapSelection article");
    if (!article) return;

    const id = article.dataset.id;
    if (!id) return;
    if (target.matches("span.icon-cw")) regeneratePreview(article);
    setSelected(id);
  });

  const tectonics = ensureEl("heightmapSelection").querySelector<HTMLElement>(`[data-id="${TECTONICS_ID}"]`)!;
  TectonicsSection.addListeners(() => {
    setSelected(TECTONICS_ID);
    drawPreview(tectonics);
  });

  ensureEl("heightmapSelectionRenderOcean").addEventListener("change", redrawAll);
  ensureEl("heightmapSelectionColorScheme").addEventListener("change", redrawAll);
  ensureEl("heightmapSelectionRedrawPreview").addEventListener("click", redrawAll);
  ensureEl("heightmapSelectionEditTemplates").addEventListener("click", event =>
    confirmHeightmapEdit(event.currentTarget as HTMLElement)
  );
  ensureEl("heightmapSelectionImportHeightmap").addEventListener("click", event =>
    confirmHeightmapEdit(event.currentTarget as HTMLElement)
  );
}

function getSelected(): string | undefined {
  return ensureEl("heightmapSelection").querySelector<HTMLElement>(".selected")?.dataset?.id;
}

function setSelected(id: string): void {
  const $heightmapSelection = ensureEl("heightmapSelection");
  $heightmapSelection.querySelector(".selected")?.classList?.remove("selected");
  $heightmapSelection.querySelector(`[data-id="${id}"]`)?.classList?.add("selected");
}

function getSeed(): string | undefined {
  return ensureEl("heightmapSelection").querySelector<HTMLElement>(".selected")?.dataset?.seed;
}

function getGraphConfig() {
  const { width, height, density, sampling, jitter } = options.generation.graph;
  return { width, height, points: getPointsNumber(density), sampling, jitter };
}

function getGraph(): GridGraph {
  const config = graphConfig ?? getGraphConfig();
  const current = options.map.graph;
  const keys = ["width", "height", "points", "sampling", "jitter"] as const;
  if (keys.some(key => current[key] !== config[key])) {
    return Grid.generate(initialSeed, config);
  }
  const preview = structuredClone(grid);
  Grid.resetHeights(preview);
  return preview;
}

function drawTemplatePreview(id: string): void {
  const previewGraph = graph;
  const previewConfig = graphConfig;
  if (!previewGraph || !previewConfig) return;

  const heights = HeightmapGenerator.fromTemplate(previewGraph, id, previewConfig);
  const dataUrl = getHeightmapPreview(heights);
  const article = ensureEl("heightmapSelection").querySelector(`[data-id="${id}"]`);
  article?.querySelector("img")?.setAttribute("src", dataUrl);
}

async function drawPrecreatedHeightmap(id: string): Promise<void> {
  const previewGraph = graph;
  const previewConfig = graphConfig;
  if (!previewGraph || !previewConfig) return;

  const heights = await HeightmapGenerator.fromPrecreated(previewGraph, id, previewConfig);
  if (previewGraph !== graph) return;
  const dataUrl = getHeightmapPreview(heights);
  const article = ensureEl("heightmapSelection").querySelector(`[data-id="${id}"]`);
  article?.querySelector("img")?.setAttribute("src", dataUrl);
}

function regeneratePreview(article: HTMLElement): void {
  if (!graph) return;

  Grid.resetHeights(graph);
  article.dataset.seed = generateSeed();
  drawPreview(article);
}

function drawPreview({ dataset: { id, seed } }: HTMLElement): void {
  if (!id || !seed || !graph || !graphConfig) return;
  Math.random = Alea(seed);

  if (id === TECTONICS_ID) TectonicsSection.draw(graph, graphConfig, seed, getHeightmapPreview);
  else if (id in heightmapTemplates) drawTemplatePreview(id);
  else drawPrecreatedHeightmap(id);
}

function redrawAll(): void {
  if (!graph) return;

  Grid.resetHeights(graph);
  const articles = ensureEl("heightmapSelection").querySelectorAll<HTMLElement>("article");
  for (const article of articles) drawPreview(article);
}

function confirmHeightmapEdit(el: HTMLElement): void {
  const tool = el.dataset.tool;
  if (!tool) return;

  Dialog.confirm({
    title: el.dataset.tip ?? "",
    message: sentences(t("Opening the tool will erase the current map"), t("Are you sure you want to proceed?")),
    confirm: t("Continue"),
    onConfirm: () => Controllers.HeightmapEditor.open({ mode: "erase", tool })
  });
}

function getHeightmapPreview(heights: Uint8Array | null, width?: number): string {
  if (!graph || !graphConfig || !heights?.length) return "";

  const scheme = HeightmapColorSchemes.get(ensureEl<HTMLSelectElement>("heightmapSelectionColorScheme").value);
  const renderOcean = ensureEl<HTMLInputElement>("heightmapSelectionRenderOcean").checked;
  const dataUrl = drawHeights({
    heights,
    raster: Grid.getRaster(graph, graphConfig.width, graphConfig.height),
    scheme,
    renderOcean,
    width
  });
  return dataUrl;
}

export const HeightmapSelection = { open };
