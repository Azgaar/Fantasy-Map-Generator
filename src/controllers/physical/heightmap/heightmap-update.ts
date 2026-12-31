// Rebuilds the map for new heights, however they were edited: Keep changes the land heights alone, Risk carries the
// data over to the new land, Erase generates all of it anew

import { ErasePipeline } from "@/model/generation-pipeline";
import { MapRestoration } from "@/model/map-restoration";
import { Plates } from "@/model/physical/tectonics/map-plates";
import type { PlateMap } from "@/model/physical/tectonics/plates";
import { Layers } from "@/renderers/layers/layers";
import { OceanCanvas } from "@/renderers/layers/ocean/ocean-canvas";
import { undraw } from "@/renderers/undraw";
import { refreshEditors, showReports } from "@/ui/dialog/dialog-helpers";
import { toast } from "@/ui/toasts";
import { sentences, t } from "@/utils/i18n";
import { log } from "@/utils/logger";
import { ensureEl } from "@/utils/node-utils";

export type HeightmapUpdateMode = "keep" | "risk" | "erase";

interface HeightmapChange {
  heights: Uint8Array;
  previousHeights: Uint8Array;
  plates?: PlateMap; // edited along with the heights, else kept unless the land was reworked
  erosion: boolean; // rivers are made anew and carve the land; Keep has none
  layers: string[]; // to turn on once the map is rebuilt
}

class HeightmapUpdateController {
  /** clear what will not fit the new heights; all layers must be off */
  clearDrawing(mode: HeightmapUpdateMode): void {
    if (mode === "erase") undraw();
    else if (mode === "keep") Layers.get("landmass").getEl().replaceChildren();
    else {
      for (const el of ensureEl("deftemp").querySelectorAll(":is(#land, #water, #sea) path, #featurePaths path"))
        el.remove();
      Layers.get("coastline")
        .find()
        ?.querySelectorAll("use")
        .forEach(el => {
          el.remove();
        });
      Layers.get("lakes")
        .find()
        ?.querySelectorAll("path")
        .forEach(el => {
          el.remove();
        });
      OceanCanvas.clear();
    }
  }

  /** rebuild and redraw the map; a failed Risk leaves it as it was */
  async apply(mode: HeightmapUpdateMode, change: HeightmapChange): Promise<void> {
    let regenerated = false; // only a finished erase run has reports to show
    try {
      if (mode === "erase") {
        await this.erase(change);
        regenerated = true;
      } else if (mode === "keep") this.keep(change);
      else this.risk(change);
    } catch (error) {
      log.error(error);
      const failed = t("Failed to apply the edited heightmap: {{error}}", { error: (error as Error).message });
      toast(mode === "risk" ? sentences(failed, t("The map is unchanged")) : failed, "error");
    }

    Layers.draw("ocean", "landmass", "lakes", "coastline");
    Layers.set(change.layers);
    if (regenerated) showReports();
  }

  private async erase({ heights, previousHeights, plates, erosion }: HeightmapChange): Promise<void> {
    pack.cultures = [];
    pack.burgs = [];
    pack.states = [];
    pack.provinces = [];
    pack.religions = [];
    pack.relief = [];
    pack.zones = [];

    grid.cells.h = heights;
    // before the volcanoes are placed
    if (plates) Plates.set(grid, plates);
    else Plates.clearIfReworked(previousHeights);
    await ErasePipeline.run({ erosion });
  }

  private keep({ heights, previousHeights }: HeightmapChange): void {
    grid.cells.h = heights;
    for (const i of pack.cells.i) pack.cells.h[i] = heights[pack.cells.g[i]];
    Plates.clearIfReworked(previousHeights);
  }

  private risk({ heights, previousHeights, plates, erosion }: HeightmapChange): void {
    grid.cells.h = previousHeights; // the map is consistent again, so a failed edit can roll back to it
    MapRestoration.applyHeights(heights, { erosion, plates });
    refreshEditors();
    Layers.get("ice").find()?.replaceChildren();
  }
}

export const HeightmapUpdate = new HeightmapUpdateController();
