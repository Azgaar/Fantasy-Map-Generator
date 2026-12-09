import { type DriveStep, driver } from "driver.js";

import { ensureEl } from "@/utils/node-utils";
import "driver.js/dist/driver.css";
import { Controllers } from "@/controllers";
import { App } from "@/ui/app-commands";
import { Dialog } from "@/ui/dialog/dialog";
import { t } from "@/utils/i18n";

function closeOptionsPanel() {
  const options = ensureEl("options");
  if (options && options.style.display !== "none") {
    ensureEl("optionsHide")?.click();
  }
}

let activeTour: ReturnType<typeof driver> | null = null;

function start() {
  if (activeTour?.isActive()) return;
  closeOptionsPanel();

  const tour = driver({
    showProgress: true,
    allowClose: true,
    popoverClass: "fmg-tour",
    overlayColor: "rgb(0,0,0)",
    overlayOpacity: 0.75,
    stagePadding: 4,
    stageRadius: 4,
    // the popover carries its own style, gone with it when the tour ends
    onPopoverRender: popover => {
      if (popover.wrapper.querySelector("style")) return;
      popover.wrapper.insertAdjacentHTML(
        "afterbegin",
        /* html */ `<style>
        .fmg-tour.driver-popover {
          background-color: #ffffff;
          color: #000000;
          border: 1px solid #cccccc;
          border-radius: 4px;
          font-family: Georgia, serif;
        }
        .fmg-tour .driver-popover-title {
          color: #000000;
          font-size: 1.1em;
          border-bottom: 1px solid #cccccc;
          padding-bottom: 0.4em;
          margin-bottom: 0.5em;
        }
        .fmg-tour .driver-popover-description {
          font-size: 0.9em;
          line-height: 1.5;
        }
        .fmg-tour .driver-popover-progress-text {
          color: #666666;
          font-size: 0.8em;
        }
        .fmg-tour .driver-popover-close-btn {
          color: #000000;
        }
        .fmg-tour .driver-popover-footer button {
          background-color: #f0f0f0;
          border: 1px solid #cccccc;
          border-radius: 3px;
          color: #000000;
          cursor: pointer;
        }
        /* tooltip demo step: hide the overlay and restore all pointer events so the map is fully hoverable */
        body.tour-free-roam .driver-overlay {
          opacity: 0 !important;
        }
        body.tour-free-roam * {
          pointer-events: auto !important;
        }
        </style>`
      );
    },
    onDestroyed: () => {
      activeTour = null;
      document.removeEventListener("keydown", handleKeydown);
      hideHeightmapCustomizationPanel();
      Dialog.closeAll();
      closeOptionsPanel();
    },
    steps: browsingSteps([
      {
        popover: {
          title: t("Welcome to Fantasy Map Generator"),
          description: t(
            "This quick tour covers the essential controls. Use Next/Previous to navigate, or press Esc to exit at any time."
          )
        }
      },
      {
        element: "#map",
        popover: {
          title: t("Navigate the Map"),
          description: t(
            "Scroll the mouse wheel to zoom in and out. Click and drag on the map to pan. Double-click a location to center on it."
          ),
          onNextClick: () => {
            document.body.classList.add("tour-free-roam");
            advanceTour(tour);
          }
        }
      },
      {
        element: "#statusLine",
        onHighlightStarted: () => {
          document.body.classList.add("tour-free-roam");
        },
        popover: {
          title: t("Hover Tooltips"),
          description: t(
            "Hover over any button (when the tour is over) to see what it does next to the pointer. On the map, the line at the bottom describes the burg, label or cell under the pointer, or else shows the hints of the tool in use. Click Next when you're ready to continue."
          ),
          side: "top",
          align: "center"
        }
      },
      {
        element: "#optionsTrigger",
        onHighlightStarted: () => {
          document.body.classList.remove("tour-free-roam");
          closeOptionsPanel();
        },
        popover: {
          title: t("Open the Options Menu"),
          description: t("Click this arrow button to open the main options panel where all configuration tabs live."),
          side: "right",
          onNextClick: () => {
            const options = ensureEl("options");
            if (options.style.display === "none") ensureEl("optionsTrigger").click();
            advanceTour(tour);
          }
        }
      },

      // ── Layers tab ──────────────────────────────────────────────────────────
      {
        element: "#layersTab",
        onHighlightStarted: () => {
          ensureEl("layersTab")?.click();
        },
        popover: {
          title: t("Layers Tab"),
          description: t("The Layers tab controls which map elements are visible on the map."),
          side: "bottom"
        }
      },
      {
        element: "#layersPreset",
        onHighlightStarted: () => {
          ensureEl("layersTab")?.click();
        },
        popover: {
          title: t("Layer Presets"),
          description: t(
            "Choose a preset to instantly show or hide common layer combinations: Political, Physical, Religions, and more."
          ),
          side: "bottom"
        }
      },
      {
        element: "#mapLayers",
        onHighlightStarted: () => {
          ensureEl("layersTab")?.click();
        },
        popover: {
          title: t("Toggle Individual Layers"),
          description: t(
            "Click any layer name to toggle it on or off. The button at the end of the preset row changes the layer order."
          ),
          side: "right"
        }
      },

      // ── Style tab ────────────────────────────────────────────────────────────
      {
        element: "#styleTab",
        onHighlightStarted: () => {
          ensureEl("styleTab")?.click();
        },
        popover: {
          title: t("Style Tab"),
          description: t(
            "The Style tab controls the visual appearance of the map — color schemes, opacity, line weights, and other properties for each map element."
          ),
          side: "bottom"
        }
      },
      {
        element: "#stylePreset",
        onHighlightStarted: () => {
          ensureEl("styleTab")?.click();
        },
        popover: {
          title: t("Style Presets"),
          description: t(
            "Click to open the preset gallery and pick a color scheme for the map. The entire map's color palette updates instantly."
          ),
          side: "bottom"
        }
      },
      {
        element: "#styleElementSelect",
        onHighlightStarted: () => {
          ensureEl("styleTab")?.click();
        },
        popover: {
          title: t("Individual Style Settings"),
          description: t(
            "Select a specific map element from this dropdown to adjust its colors, opacity, stroke width, and other visual properties."
          ),
          side: "bottom"
        }
      },

      // ── Options tab ──────────────────────────────────────────────────────────
      {
        element: "#optionsTab",
        onHighlightStarted: () => {
          ensureEl("optionsTab")?.click();
        },
        popover: {
          title: t("Options Tab"),
          description: t(
            "The Options tab lets you configure world generation parameters like the number of states, cultures, religions, and other settings that shape the generated world."
          ),
          side: "bottom"
        }
      },
      {
        element: "#optionsContent",
        onHighlightStarted: () => {
          ensureEl("optionsTab")?.click();
        },
        popover: {
          title: t("Generation Options"),
          description: t(
            "Set world parameters like the number of cultures, states, and religions before generating a new map. UI preferences like tooltips and autosave are also here."
          ),
          side: "right"
        }
      },
      {
        element: "#configureWorld",
        onHighlightStarted: () => {
          Dialog.closeAll();
          ensureEl("optionsTab")?.click();
        },
        popover: {
          title: t("Climate"),
          description: t(
            "This button opens the World Configurator where you can set the map's position on the globe, adjust equatorial and polar temperatures, and configure precipitation to shape the world's climate."
          ),
          side: "right",
          onNextClick: () => {
            advanceTour(tour);
          }
        }
      },
      {
        element: "#worldConfigurator",
        disableActiveInteraction: false,
        onHighlightStarted: () => {
          void Controllers.WorldConfigurator.open();
        },
        popover: {
          title: t("World Configurator"),
          description: t(
            "Here you can set temperatures at the equator and poles, control wind direction and precipitation, and position the map on the globe. Changes affect biome and climate generation."
          ),
          side: "right",
          onNextClick: () => {
            Dialog.closeAll();
            ensureEl("toolsTab")?.click();
            advanceTour(tour);
          }
        }
      },

      // ── Tools tab ────────────────────────────────────────────────────────────
      {
        element: "#toolsTab",
        onHighlightStarted: () => {
          ensureEl("toolsTab")?.click();
        },
        popover: {
          title: t("Tools Tab"),
          description: t(
            "The Tools tab gives you direct access to all of the map's editors: terrain, biomes, states, cultures, religions, routes, and more."
          ),
          side: "bottom"
        }
      },
      {
        element: "#editHeightmapButton",
        onHighlightStarted: () => {
          ensureEl("toolsTab")?.click();
        },
        popover: {
          title: t("Edit Heightmap"),
          description: t(
            "Open the Heightmap editor to manually sculpt terrain by raising or lowering elevation. Changes here reshape coastlines, rivers, and biomes."
          ),
          side: "right",
          onNextClick: () => {
            advanceTour(tour);
          }
        }
      },
      {
        element: "#heightmapMenu",
        disableActiveInteraction: false,
        onHighlightStarted: () => {
          const toolsContent = ensureEl("toolsContent");
          const heightmapMenu = ensureEl("heightmapMenu");
          toolsContent.style.display = "none";
          heightmapMenu.style.display = "block";
        },
        onDeselected: () => {
          hideHeightmapCustomizationPanel();
        },
        popover: {
          title: t("Heightmap Editor"),
          description: t(
            "The Heightmap editor panel lets you paint terrain directly on the map. You can raise or lower land, apply templates, convert an image into a heightmap, or preview the terrain in 3D."
          ),
          side: "right"
        }
      },

      // ── About tab ────────────────────────────────────────────────────────────
      {
        element: "#aboutTab",
        onHighlightStarted: () => {
          ensureEl("aboutTab")?.click();
        },
        popover: {
          title: t("About Tab"),
          description: t(
            "The About tab has links to documentation, video tutorials, the community Discord, and version information."
          ),
          side: "bottom"
        }
      },
      {
        element: "#aboutContent",
        onHighlightStarted: () => {
          ensureEl("aboutTab")?.click();
        },
        popover: {
          title: t("About & Resources"),
          description: t(
            "Find the Quick Start guide, video tutorials, hotkey reference, Discord community, and changelog here. The project is open source and actively maintained."
          ),
          side: "right"
        }
      },

      // ── Export / Save / Load ─────────────────────────────────────────────────
      {
        element: "#exportButton",
        onHighlightStarted: () => {
          Dialog.closeAll();
        },
        popover: {
          title: t("Export"),
          description: t(
            "Click Export to open the export dialog where you can download the map as an SVG, PNG, or JPEG image, split it into tiles, or export the world data as JSON."
          ),
          side: "top",
          onNextClick: () => {
            advanceTour(tour);
          }
        }
      },
      {
        element: "#exportMapData",
        disableActiveInteraction: false,
        onHighlightStarted: () => {
          App.showExportPane();
        },
        popover: {
          title: t("Export Options"),
          description: t(
            "Download the map as a vector SVG, raster PNG or JPEG, or tiled PNG set. You can also export the full world data as JSON for use in other tools."
          ),
          side: "top",
          onNextClick: () => {
            Dialog.closeAll();
            advanceTour(tour);
          }
        }
      },
      {
        element: "#saveButton",
        popover: {
          title: t("Save and Load Maps"),
          description: t(
            "Click Save to download a .map file preserving your entire world. Click Load to open a previously saved file and continue where you left off."
          ),
          side: "top",
          onNextClick: () => {
            tour.destroy();
            closeOptionsPanel();
          }
        }
      }
    ])
  });

  function isEditableTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    if (target.isContentEditable) return true;
    return !!target.closest("input, textarea, select, [contenteditable], [contenteditable='plaintext-only']");
  }

  function handleKeydown(e: KeyboardEvent): void {
    if (!tour.isActive() || isEditableTarget(e.target)) return;
    if (e.key === "ArrowDown" || e.key === "ArrowRight") {
      e.preventDefault();
      e.stopPropagation();
      document.querySelector<HTMLElement>(".driver-popover-next-btn")?.click();
    } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
      e.preventDefault();
      e.stopPropagation();
      document.querySelector<HTMLElement>(".driver-popover-prev-btn")?.click();
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      tour.destroy();
    }
  }

  activeTour = tour;
  document.addEventListener("keydown", handleKeydown);
  tour.drive();
}

// the tabs a view-only map hides and the Save it disables
const EDITING_STEPS = [
  "#styleTab",
  "#stylePreset",
  "#styleElementSelect",
  "#optionsTab",
  "#optionsContent",
  "#configureWorld",
  "#worldConfigurator",
  "#toolsTab",
  "#editHeightmapButton",
  "#heightmapMenu",
  "#saveButton"
];

function browsingSteps(steps: DriveStep[]): DriveStep[] {
  if (!options.map.viewOnly) return steps;
  return steps.filter(step => typeof step.element !== "string" || !EDITING_STEPS.includes(step.element));
}

function hideHeightmapCustomizationPanel() {
  const heightmapMenu = ensureEl("heightmapMenu");
  if (heightmapMenu.style.display !== "block") return;
  heightmapMenu.style.display = "none";
  ensureEl("toolsContent").style.display = "block";
}

// Let the browser finish the click before Driver.js replaces its popover. Several tour steps
// open or close panels in their callback, and replacing the clicked button during dispatch can
// leave Playwright (and real pointer users) waiting on a moving target.
function advanceTour(tour: ReturnType<typeof driver>): void {
  setTimeout(() => {
    if (tour.isActive()) tour.moveNext();
  });
}

export const UiTour = { start };
