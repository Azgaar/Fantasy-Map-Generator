import { type DriveStep, driver } from "driver.js";

import { ensureEl } from "@/utils/node-utils";
import "driver.js/dist/driver.css";
import { Dialog } from "@/ui/dialog/dialog";
import { sentences, t } from "@/utils/i18n";

function closeOptionsPanel() {
  const options = ensureEl("options");
  if (options && options.style.display !== "none") {
    ensureEl("optionsHide")?.click();
  }
}

let activeTour: ReturnType<typeof driver> | null = null;

function start() {
  if (activeTour?.isActive()) return;
  Dialog.closeAll();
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
        element: MAP_LABELS,
        onHighlightStarted: () => {
          document.body.classList.remove("tour-free-roam");
        },
        popover: {
          title: t("Edit on the Map"),
          description: sentences(
            t("Click a label, burg, river, route or marker on the map to edit it"),
            t("Right-click any spot to list everything there")
          )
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

      // ── one or two steps per tab ─────────────────────────────────────────────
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
        element: "#toolsContent",
        onHighlightStarted: () => {
          ensureEl("toolsTab")?.click();
        },
        popover: {
          title: t("Tools Tab"),
          description: t(
            "The Tools tab gives you direct access to all of the map's editors: terrain, biomes, states, cultures, religions, routes, and more."
          ),
          side: "right"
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

      // ── the bar under the tabs ───────────────────────────────────────────────
      {
        element: "#newMapButton",
        popover: {
          title: t("New Map"),
          description: sentences(
            t("Click New Map to generate another world from the current options"),
            t("It replaces the map on screen, so save the one you want to keep first")
          ),
          side: "top"
        }
      },
      {
        element: "#exportButton",
        popover: {
          title: t("Export"),
          description: t(
            "Click Export to open the export dialog where you can download the map as an SVG, PNG, or JPEG image, split it into tiles, or export the world data as JSON."
          ),
          side: "top"
        }
      },
      {
        element: "#saveButton",
        popover: {
          title: t("Save and Load Maps"),
          description: t(
            "Click Save to download a .map file preserving your entire world. Click Load to open a previously saved file and continue where you left off."
          ),
          side: "top"
        }
      },
      {
        element: "#searchButton",
        popover: {
          title: t("Search", { context: "button" }),
          description: t("Press Space to search the map and run commands"),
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

const MAP_LABELS = "[data-layer=labels]";

// the editing a view-only map turns off: clicks on the map, the tabs it hides and the Save it disables
const EDITING_STEPS = [MAP_LABELS, "#stylePreset", "#optionsContent", "#toolsContent", "#saveButton"];

function browsingSteps(steps: DriveStep[]): DriveStep[] {
  if (!options.map.viewOnly) return steps;
  return steps.filter(step => typeof step.element !== "string" || !EDITING_STEPS.includes(step.element));
}

// Let the browser finish the click before Driver.js replaces its popover. A step that opens the menu
// in its callback would otherwise replace the clicked button during dispatch and leave Playwright
// (and real pointer users) waiting on a moving target.
function advanceTour(tour: ReturnType<typeof driver>): void {
  setTimeout(() => {
    if (tour.isActive()) tour.moveNext();
  });
}

export const UiTour = { start };
