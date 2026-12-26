// Biome rules: the land each biome is given at generation, by rules of Köppen class, height, temperature, precipitation and water nearby. Opened from the Biomes Editor

import { BIOME_WATERS, type BiomeWater, type BiomeRule as Rule } from "@/data/biomes";
import { KOPPEN_CLASSES } from "@/data/koppen";
import { Biomes } from "@/model/physical/biomes-generator";
import { Dialog } from "@/ui/dialog/dialog";
import { pickKoppen } from "@/ui/dialog/koppen-picker";
import { pickLimitation } from "@/ui/dialog/limitation-picker";
import { type EditorColumn, getRowId, initColumnVisibility, renderEditorHeader } from "@/ui/dialog/table";
import { sentences, t } from "@/utils/i18n";
import { ensureEl } from "@/utils/node-utils";
import { escapeHtml } from "@/utils/string-utils";

const DIALOG_ID = "biomeRulesEditor";
const POSITION = { my: "center", at: "center", of: "svg" };

const COLUMNS: EditorColumn[] = [
  { key: "biome", label: t("Biome"), width: "15em", permanent: true },
  { key: "koppen", label: t("Köppen"), width: "21em", tip: t("Köppen classes the biome is given"), permanent: true },
  { key: "height", label: t("Height"), width: "7em", tip: t("Height range, 20 (sea level) to 100") },
  { key: "temp", label: t("Temperature"), width: "7em", tip: t("Temperature range in °C") },
  { key: "prec", label: t("Precipitation"), width: "9em", tip: t("Precipitation range in mm a year") },
  { key: "water", label: t("Water"), width: "10em", tip: t("Water the cell touches, any of the picked") },
  { key: "actions", width: "2.6em", permanent: true }
];

const WATERS: Record<BiomeWater, { name: string; color: string }> = {
  ocean: { name: t("Ocean"), color: "#466eab" },
  lake: { name: t("Lake"), color: "#a6c1fd" },
  river: { name: t("River"), color: "#5d97bb" }
};

const STYLE = /* css */ `
  #${DIALOG_ID} .states { align-items: start; }
  #${DIALOG_ID} .states:not([data-rule="0"]) { margin-top: calc(-.1em - 1px); border-top-color: transparent; } /* a biome's rules read as one block */
  #${DIALOG_ID} .states [data-col] input { width: 3em; text-align: center; -moz-appearance: textfield; }
  #${DIALOG_ID} .states [data-col] input::-webkit-inner-spin-button { display: none; }
  #${DIALOG_ID} .states [data-col] input::placeholder { opacity: .35; }
  #${DIALOG_ID} .states [data-col="prec"] input { width: 4em; }
  #${DIALOG_ID} .states [data-col="actions"] { gap: .2em; }
  #${DIALOG_ID} .biomeKoppen { flex-wrap: wrap; gap: 0 .7em; white-space: normal; cursor: pointer; }
  #${DIALOG_ID} .biomeKoppen > span { display: inline-flex; align-items: center; gap: .25em; }
  #${DIALOG_ID} .biomeKoppen > i, #${DIALOG_ID} .biomeWater > i { opacity: .5; }
  #${DIALOG_ID} .biomeWater { white-space: normal; cursor: pointer; }
`;

type Range = "height" | "temp" | "prec";

class BiomeRulesController {
  private draft: number | null = null; // the biome with an empty line for one more rule

  /** `onApply` re-defines the biomes of the Map by the rules */
  open(onApply: () => void): void {
    Dialog.destroy(DIALOG_ID);
    ensureEl("dialogs").insertAdjacentHTML(
      "beforeend",
      /* html */ `<div id="${DIALOG_ID}" class="dialog editorDialog">
        <style>${STYLE}</style>
        ${renderEditorHeader({ dialogId: DIALOG_ID, columns: COLUMNS })}
        <div id="${DIALOG_ID}Body" class="table"></div>
        <div class="totalLine">
          <div style="margin-left: 4px">${t("Land takes the biome of the rule that asks the most of those it meets, the later one of equals; else {{- biome}}", { biome: escapeHtml(options.map.biomes[Biomes.getUnclaimed(false)].name) })}</div>
        </div>
        <div class="editorToolbar">
          <button id="${DIALOG_ID}Apply" data-tip="${sentences(t("Re-define biomes of all cells by the rules"), t("Painted biomes are replaced"))}" class="icon-check"></button>
          <button id="${DIALOG_ID}Restore" data-tip="${t("Restore default data")}" class="icon-history"></button>
        </div>
      </div>`
    );
    initColumnVisibility({
      dialogId: DIALOG_ID,
      columns: COLUMNS,
      onUpdate: () => Dialog.update(DIALOG_ID, { width: "fit-content", position: POSITION })
    });

    const body = ensureEl(`${DIALOG_ID}Body`);
    body.addEventListener("change", this.change);
    body.addEventListener("click", this.click);
    ensureEl(`${DIALOG_ID}Apply`).addEventListener("click", onApply);
    ensureEl(`${DIALOG_ID}Restore`).addEventListener("click", this.restore);

    this.render();
    Dialog.open(DIALOG_ID, {
      title: t("Biome Rules"),
      width: "fit-content",
      position: POSITION,
      onClose: () => {
        this.draft = null;
        Dialog.destroy(DIALOG_ID);
      }
    });
  }

  private render(): void {
    const emptyIsOpen = t("An empty bound is open");
    const clickToChange = t("Click to change");
    const range = (key: Range, rule: Rule, attributes = "") =>
      [0, 1]
        .map(
          bound =>
            `<input type="number" data-field="${key}.${bound}" value="${rule[key]?.[bound] ?? ""}" step="1" placeholder="${t("Any")}" ${attributes} />`
        )
        .join("–");

    ensureEl(`${DIALOG_ID}Body`).innerHTML = options.map.biomes
      .filter(biome => !biome.removed)
      .flatMap(({ i, name, color, rules = [] }) => {
        const lines: Rule[] = this.draft === i || !rules.length ? [...rules, {}] : rules;
        return lines.map((rule, index) => {
          const isRule = index < rules.length;
          const classes = rule.koppen
            ?.map(code => {
              const { name, color } = KOPPEN_CLASSES[code];
              return `<span data-tip="${sentences(`${code}: ${name}`, clickToChange)}"><fill-box fill="${color}" size=".8em" disabled></fill-box>${code}</span>`;
            })
            .join("");
          const noLimit = isRule || rules.length ? `<i>${t("Any")}</i>` : "—";
          const tip = isRule || rules.length ? COLUMNS[1].tip! : t("The biome has no rules: it is only painted");
          const biome = `<fill-box fill="${color}" size=".9em" disabled></fill-box><span>${escapeHtml(name)}</span>`;
          return /* html */ `<div class="states" data-id="${i}" data-rule="${index}">
            <div data-col="biome">${index ? "" : biome}</div>
            <div data-col="koppen" class="biomeKoppen" data-tip="${sentences(tip, clickToChange)}">${classes ?? noLimit}</div>
            <div data-col="height" data-tip="${sentences(COLUMNS[2].tip!, emptyIsOpen)}">${range("height", rule, `min="${Biomes.is(i, "water") ? 0 : 20}" max="100"`)}</div>
            <div data-col="temp" data-tip="${sentences(COLUMNS[3].tip!, emptyIsOpen)}">${range("temp", rule)}</div>
            <div data-col="prec" data-tip="${sentences(COLUMNS[4].tip!, emptyIsOpen)}">${range("prec", rule, 'min="0"')}</div>
            <div data-col="water" class="biomeWater" data-tip="${sentences(COLUMNS[5].tip!, clickToChange)}">${rule.water?.map(water => WATERS[water].name).join(", ") ?? noLimit}</div>
            <div data-col="actions">
              ${isRule ? `<span class="icon-trash-empty pointer" data-tip="${t("Remove rule")}"></span>` : ""}
              ${index === lines.length - 1 && isRule ? `<span class="icon-plus pointer" data-tip="${t("Add one more rule: the biome is given the land of any of its rules")}"></span>` : ""}
            </div>
          </div>`;
        });
      })
      .join("");
  }

  /** a rule as the user left it, checked by the model; a rule left empty is dropped */
  private set(line: HTMLElement, edit: (rule: Rule) => void): void {
    const { biomeId, index } = this.getLine(line);
    const rules = structuredClone(options.map.biomes[biomeId].rules ?? []);
    rules[index] ??= {};
    edit(rules[index]);
    Biomes.setRules(biomeId, rules);
    this.draft = null;
    this.render();
  }

  private getLine(element: HTMLElement): { biomeId: number; index: number } {
    return { biomeId: getRowId(element), index: Number(element.closest<HTMLElement>(".states")?.dataset.rule) };
  }

  private readonly change = (event: Event): void => {
    const input = event.target as HTMLInputElement;
    const [key, bound] = (input.dataset.field ?? "").split(".") as [Range, "0" | "1"];
    if (!bound) return;

    this.set(input, rule => {
      const moved = Number(bound);
      const range: NonNullable<Rule[Range]> = [...(rule[key] ?? [null, null])];
      range[moved] = input.value === "" ? null : Math.round(Number(input.value));

      // a bound moved past the other one drags it along, so a range never inverts into matching nothing
      const [min, max] = range;
      if (min !== null && max !== null && min > max) range[1 - moved] = range[moved];
      rule[key] = range;
    });
  };

  private readonly click = (event: Event): void => {
    const target = event.target as HTMLElement;
    if (target.closest(".biomeKoppen")) this.pickClasses(target);
    else if (target.closest(".biomeWater")) this.pickWater(target);
    else if (target.closest(".icon-plus")) this.addLine(getRowId(target));
    else if (target.closest(".icon-trash-empty")) this.removeRule(target);
  };

  private pickClasses(line: HTMLElement): void {
    const { biomeId, index } = this.getLine(line);
    const { name, rules } = options.map.biomes[biomeId];
    pickKoppen({
      title: t("Limit rule"),
      heading: `${name}: ${t("Köppen classes the biome is given")}`,
      allowed: rules?.[index]?.koppen,
      exact: true,
      onApply: codes =>
        this.setPicked(biomeId, index, rule => {
          rule.koppen = codes;
        })
    });
  }

  private pickWater(line: HTMLElement): void {
    const { biomeId, index } = this.getLine(line);
    const { name, rules } = options.map.biomes[biomeId];
    pickLimitation({
      title: t("Limit rule"),
      heading: `${name}: ${COLUMNS[5].tip}`,
      items: BIOME_WATERS.map((water, i) => ({ i: i + 1, ...WATERS[water] })),
      allowed: rules?.[index]?.water?.map(water => BIOME_WATERS.indexOf(water) + 1),
      exact: true,
      onApply: picked =>
        this.setPicked(biomeId, index, rule => {
          rule.water = BIOME_WATERS.filter((_, i) => picked.includes(i + 1));
        })
    });
  }

  /** a rule edited from a picker, if its line is still there */
  private setPicked(biomeId: number, index: number, edit: (rule: Rule) => void): void {
    const row = ensureEl(`${DIALOG_ID}Body`).querySelector<HTMLElement>(`[data-id="${biomeId}"][data-rule="${index}"]`);
    if (row) this.set(row, edit);
  }

  private addLine(biomeId: number): void {
    this.draft = biomeId;
    this.render();
  }

  private removeRule(line: HTMLElement): void {
    const { biomeId, index } = this.getLine(line);
    Biomes.setRules(biomeId, options.map.biomes[biomeId].rules?.toSpliced(index, 1) ?? null);
    this.draft = null;
    this.render();
  }

  private readonly restore = (): void => {
    Biomes.restoreRules();
    this.draft = null;
    this.render();
  };
}

export const BiomeRules = new BiomeRulesController();
