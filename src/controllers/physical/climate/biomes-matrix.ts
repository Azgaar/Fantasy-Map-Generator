// The biomes matrix: the biome a land cell gets by its moisture and temperature. Opened from the Biomes Editor
import { Biomes } from "@/model/physical/biomes-generator";
import { convertTemperature } from "@/model/units";
import { Dialog } from "@/ui/dialog/dialog";
import type { FillBoxElement } from "@/ui/elements/fill-box";
import { sentences, t } from "@/utils/i18n";
import { ensureEl } from "@/utils/node-utils";
import { escapeHtml } from "@/utils/string-utils";

const DIALOG_ID = "biomesMatrix";
const WARMEST = 20; // °C of the first temperature band; each next band is a degree colder
const LABEL_EVERY = 5; // temperature bands between two labels

class BiomesMatrixController {
  /** `onApply` re-defines the biomes of the Map by the matrix */
  open(onApply: () => void): void {
    Dialog.destroy(DIALOG_ID);
    ensureEl("dialogs").insertAdjacentHTML("beforeend", this.getHtml());

    const grid = ensureEl("biomesMatrixGrid");
    grid.addEventListener("pointerdown", this.place);
    grid.addEventListener("pointerover", this.place);
    ensureEl("biomesMatrixApply").addEventListener("click", onApply);
    ensureEl("biomesMatrixRestore").addEventListener("click", this.restore);

    this.draw();
    Dialog.open(DIALOG_ID, {
      title: t("Biomes Matrix"),
      position: { my: "left top", at: "left+10 top+10", of: "svg" },
      onClose: () => Dialog.destroy(DIALOG_ID)
    });
  }

  private getHtml(): string {
    const columns = options.map.biomes.matrix[0].length;
    const brushes = options.map.biomes.list
      .filter(biome => biome.i && !biome.removed)
      .map(biome => `<option value="${biome.i}">${escapeHtml(biome.name)}</option>`);

    return /* html */ `<div id="${DIALOG_ID}" class="dialog stable">
      <style>
        #${DIALOG_ID} .matrixGrid { display: grid; grid-template-columns: max-content repeat(${columns}, 1.15em); gap: 1px; align-items: center; user-select: none; }
        #${DIALOG_ID} .matrixGrid > span { font-size: 0.8em; opacity: 0.8; padding-right: 0.5em; white-space: nowrap; }
        #${DIALOG_ID} .matrixGrid > i { font-size: 0.7em; font-style: normal; opacity: 0.8; white-space: nowrap; }
        #${DIALOG_ID} fill-box { line-height: 0; }
      </style>
      <div style="margin-bottom: 0.5em">
        <label data-tip="${t("Select a biome, then click or drag over the matrix to place it")}">${t("Biome")}:
          <select id="biomesMatrixBrush">${brushes.join("")}</select>
        </label>
      </div>
      <div id="biomesMatrixGrid" class="matrixGrid"></div>
      <div style="margin-top: 0.5em">
        <button id="biomesMatrixApply" data-tip="${sentences(t("Re-define biomes of all cells by the matrix"), t("Painted biomes are replaced"))}" class="icon-check"></button>
        <button id="biomesMatrixRestore" data-tip="${t("Restore default data")}" class="icon-history"></button>
      </div>
    </div>`;
  }

  /** a click or a drag over the matrix gives its boxes the selected biome */
  private readonly place = (event: Event): void => {
    const box = (event.target as HTMLElement).closest<FillBoxElement>("fill-box");
    if (!box || (event.type === "pointerover" && !(event as PointerEvent).buttons)) return;
    const biomeId = +ensureEl<HTMLSelectElement>("biomesMatrixBrush").value;
    Biomes.setMatrix(+box.dataset.moisture!, +box.dataset.temperature!, biomeId);
    this.drawBox(box);
  };

  private readonly restore = (): void => {
    Biomes.restoreMatrix();
    this.draw();
  };

  private draw(): void {
    const { matrix } = options.map.biomes;
    const moistures = [t("Arid"), t("Dry"), t("Moist"), t("Wet"), t("Very wet")];
    const header = matrix[0]
      .map((_, band) => (band % LABEL_EVERY ? "<i></i>" : `<i>${convertTemperature(WARMEST - band)}</i>`))
      .join("");
    const rows = matrix
      .map((row, moisture) => {
        const boxes = row.map(
          (_, temperature) =>
            `<fill-box size="1.15em" data-moisture="${moisture}" data-temperature="${temperature}"></fill-box>`
        );
        return `<span>${moistures[moisture]}</span>${boxes.join("")}`;
      })
      .join("");
    const grid = ensureEl("biomesMatrixGrid");
    grid.innerHTML = `<span></span>${header}${rows}`;
    for (const box of grid.querySelectorAll<FillBoxElement>("fill-box")) this.drawBox(box);
  }

  private drawBox(box: FillBoxElement): void {
    const { list, matrix } = options.map.biomes;
    const biome = list[matrix[+box.dataset.moisture!][+box.dataset.temperature!]];
    box.fill = biome.color;
    box.dataset.tip = biome.name;
  }
}

export const BiomesMatrix = new BiomesMatrixController();
