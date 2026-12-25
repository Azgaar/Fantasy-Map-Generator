import { compressKoppen, expandKoppen, type KoppenClass } from "@/data/koppen";
import { Goods } from "@/model/economy/goods-generator";
import { Koppen } from "@/model/physical/climate/koppen";
import { convertTemperature, getHeight } from "@/model/units";
import { Dialog } from "@/ui/dialog/dialog";
import { pickKoppen } from "@/ui/dialog/koppen-picker";
import { pickLimitation } from "@/ui/dialog/limitation-picker";
import { toast } from "@/ui/toasts";
import { Catalog, t } from "@/utils/i18n";
import { ensureEl } from "@/utils/node-utils";
import { rn } from "@/utils/number-utils";

type ParamType = "none" | "number" | "koppen" | "biome" | "shore" | "featureType";

interface FnDef {
  id: string;
  label: string;
  paramType: ParamType;
  paramLabel?: string;
  defaultVal?: string;
  description: string;
  note?: string;
}

interface DistCondition {
  fnId: string;
  negate: boolean;
  koppen: KoppenClass[];
  biomes: number[];
  shoreValues: string[];
  typeValues: string[];
  numberVal: string;
}

const legend = (...entries: [string, string][]) =>
  `${entries.map(([value, label]) => `${value}: ${label}`).join(", ")}.`;
const HEIGHT_LEGEND = legend(["20", t("sea level")], ["50", t("highlands")], ["70", t("mountains")]);
const TEMPERATURE_LEGEND = legend(["-18°C", t("polar")], ["18°C", t("tropical")]);
const SHORE_LEGEND = legend(
  ["-1", t("Shallow Ocean")],
  ["-2", t("Deep Ocean")],
  ["1", t("Coastal Land")],
  ["2", t("Near Coast Land")]
);

const FN_DEFS: FnDef[] = [
  {
    id: "koppen",
    label: t("Köppen"),
    paramType: "koppen",
    description: t("Cells of specific Köppen classes")
  },
  {
    id: "biome",
    label: t("Biome"),
    paramType: "biome",
    description: t("Cells in specific biomes")
  },
  {
    id: "minHeight",
    label: t("Min Height"),
    paramType: "number",
    paramLabel: "Height (0–100)",
    defaultVal: "40",
    description: t("Cells at or above a height"),
    note: HEIGHT_LEGEND
  },
  {
    id: "maxHeight",
    label: t("Max Height"),
    paramType: "number",
    paramLabel: "Height (0–100)",
    defaultVal: "40",
    description: t("Cells at or below a height"),
    note: HEIGHT_LEGEND
  },
  {
    id: "minTemp",
    label: t("Min Temperature"),
    paramType: "number",
    paramLabel: "Temp (°C)",
    defaultVal: "10",
    description: t("Cells with average temperature at or above a value"),
    note: TEMPERATURE_LEGEND
  },
  {
    id: "maxTemp",
    label: t("Max Temperature"),
    paramType: "number",
    paramLabel: "Temp (°C)",
    defaultVal: "5",
    description: t("Cells with average temperature at or below a value"),
    note: TEMPERATURE_LEGEND
  },
  {
    id: "minPrec",
    label: t("Min Precipitation"),
    paramType: "number",
    paramLabel: "Prec (mm)",
    defaultVal: "700",
    description: t("Cells with annual precipitation at or above a value")
  },
  {
    id: "maxPrec",
    label: t("Max Precipitation"),
    paramType: "number",
    paramLabel: "Prec (mm)",
    defaultVal: "600",
    description: t("Cells with annual precipitation at or below a value")
  },
  {
    id: "shore",
    label: t("Shore Proximity"),
    paramType: "shore",
    description: t("Cells by proximity to water"),
    note: SHORE_LEGEND
  },
  {
    id: "type",
    label: t("Waterbody Type"),
    paramType: "featureType",
    description: t("Cells by waterbody type")
  },
  {
    id: "river",
    label: t("River"),
    paramType: "none",
    description: t("Cells that have a river flowing")
  },
  {
    id: "minHabitability",
    label: t("Min Habitability"),
    paramType: "number",
    paramLabel: "Habitability (0–100)",
    defaultVal: "20",
    description: t("Cells where biome habitability is at or above a value")
  },
  {
    id: "minPop",
    label: t("Min Population"),
    paramType: "number",
    paramLabel: "Points",
    defaultVal: "10",
    description: t("Cells with rural population at or above a value, in population points")
  },
  {
    id: "maxPop",
    label: t("Max Population"),
    paramType: "number",
    paramLabel: "Points",
    defaultVal: "5",
    description: t("Cells with rural population at or below a value, in population points")
  },
  {
    id: "habitability",
    label: t("Habitability"),
    paramType: "none",
    description: t("Favors more habitable cells"),
    note: t("Higher chance in habitable biomes.")
  },
  {
    id: "elevation",
    label: t("Elevation"),
    paramType: "none",
    description: t("Favors higher elevated cells"),
    note: t("Higher chance at higher altitudes.")
  },
  {
    id: "random",
    label: t("Random Chance"),
    paramType: "number",
    paramLabel: "Chance (%)",
    defaultVal: "50",
    description: t("Probability to receive the good"),
    note: `random(50): ${t("{{chance}} chance per cell", { chance: "50%" })}.`
  },
  {
    id: "nth",
    label: t("Every Nth Cell"),
    paramType: "number",
    paramLabel: "N",
    defaultVal: "5",
    description: t("Regular distribution pattern"),
    note: `nth(5): ${t("one in {{n}} eligible cells", { n: 5 })}.`
  }
];

const SHORE_OPTIONS = [
  { value: "-2", label: t("Deep Ocean") },
  { value: "-1", label: t("Shallow Ocean (adjacent to land)") },
  { value: "1", label: t("Coastal Land (adjacent to water)") },
  { value: "2", label: t("Near Coast Land") }
];

const FEATURE_TYPE_OPTIONS = [
  { value: "ocean", label: t("Ocean / Sea") },
  { value: "freshwater", label: t("Freshwater lake") },
  { value: "salt", label: t("Salt lake") },
  { value: "dry", label: t("Dry lake") },
  { value: "lava", label: t("Lava lake") },
  { value: "frozen", label: t("Frozen lake") },
  { value: "sinkhole", label: t("Sinkhole") }
];

const getBiomeName = (id: number) => options.map.biomes[id]?.name ?? String(id);

function createDefaultCondition(): DistCondition {
  return { fnId: "koppen", negate: false, koppen: [], biomes: [], shoreValues: [], typeValues: [], numberVal: "" };
}

function open(onApply: (distribution: string) => void, initialExpression = "") {
  const parsed = parseExpression(initialExpression);
  if (initialExpression && !parsed) {
    toast(t("This distribution is too complex for the visual editor"), "error");
    return; // a blank builder would replace it on Apply
  }
  const groups: DistCondition[][] = parsed ?? [[createDefaultCondition()]];

  function conditionToExpr(c: DistCondition): string {
    const def = FN_DEFS.find(f => f.id === c.fnId);
    if (!def) return "";
    let inner: string;
    switch (def.paramType) {
      case "none":
        inner = `${c.fnId}()`;
        break;
      case "number":
        if (!c.numberVal) return "";
        inner = `${c.fnId}(${c.numberVal})`;
        break;
      case "koppen":
        if (!c.koppen.length) return "";
        inner = `koppen(${compressKoppen(c.koppen)
          .map(name => `"${name}"`)
          .join(", ")})`;
        break;
      case "biome":
        if (!c.biomes.length) return "";
        inner = `biome(${c.biomes.join(", ")})`;
        break;
      case "shore":
        if (!c.shoreValues.length) return "";
        inner = `shore(${c.shoreValues.join(", ")})`;
        break;
      case "featureType":
        if (!c.typeValues.length) return "";
        inner = `type(${c.typeValues.map(v => `"${v}"`).join(", ")})`;
        break;
      default:
        return "";
    }
    return c.negate ? `!${inner}` : inner;
  }

  function generateExpression(): string {
    const groupExprs = groups
      .map(group => {
        const parts = group.map(conditionToExpr).filter(Boolean);
        if (!parts.length) return "";
        return parts.length === 1 ? parts[0] : parts.join(" && ");
      })
      .filter(Boolean);
    if (!groupExprs.length) return "";
    if (groupExprs.length === 1) return groupExprs[0];
    return groupExprs.map(g => (g.includes(" && ") ? `(${g})` : g)).join(" || ");
  }

  const popupEl = document.createElement("div");

  function updateOutput() {
    const expr = generateExpression();
    ensureEl("distExprOutput").textContent = expr;
    ensureEl<HTMLElement>("distCellCount").textContent = countMatchingCells(expr) || "";
    ensureEl<HTMLElement>("distHumanPreview").textContent = interpretDistribution(expr);
  }

  function openKoppenPicker(cond: DistCondition, onApplied: () => void) {
    pickKoppen({
      title: t("Köppen"),
      heading: t("Köppen classes"),
      allowed: cond.koppen,
      exact: true,
      onApply: codes => {
        cond.koppen = codes;
        onApplied();
      }
    });
  }

  function openBiomePicker(cond: DistCondition, onApplied: () => void) {
    pickLimitation({
      title: t("Biome"),
      heading: t("Biomes"),
      items: options.map.biomes.map(biome => ({ ...biome, i: biome.i + 1 })), // the picker skips id 0, the marine biome
      allowed: cond.biomes.map(id => id + 1),
      exact: true,
      onApply: picked => {
        cond.biomes = picked.map(i => i - 1).sort((a, b) => a - b);
        onApplied();
      }
    });
  }

  function openFeatureTypePicker(cond: DistCondition, onApplied: () => void) {
    const pickerEl = document.createElement("div");

    const list = document.createElement("div");
    list.style.cssText = "display:flex; flex-direction:column; gap:5px; padding:2px 0;";

    const entries: { value: string; cb: HTMLInputElement }[] = [];
    FEATURE_TYPE_OPTIONS.forEach(opt => {
      const label = document.createElement("label");
      label.style.cssText = "display:flex; align-items:center; gap:6px; cursor:pointer;";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.className = "native";
      cb.checked = cond.typeValues.includes(opt.value);
      entries.push({ value: opt.value, cb });
      label.appendChild(cb);
      label.appendChild(document.createTextNode(opt.label));
      list.appendChild(label);
    });
    pickerEl.appendChild(list);

    Dialog.message({
      id: "distributionFeatureTypes",
      message: pickerEl,
      title: t("Select Feature Types"),
      width: "18em",
      buttons: [
        { label: t("Cancel") },
        {
          label: t("Apply"),
          onClick: () => {
            cond.typeValues = entries.filter(e => e.cb.checked).map(e => e.value);
            onApplied();
          }
        }
      ]
    });
  }

  function openShorePicker(cond: DistCondition, onApplied: () => void) {
    const pickerEl = document.createElement("div");

    const list = document.createElement("div");
    list.style.cssText = "display:flex; flex-direction:column; gap:5px; padding:2px 0;";

    const entries: { value: string; cb: HTMLInputElement }[] = [];
    SHORE_OPTIONS.forEach(opt => {
      const label = document.createElement("label");
      label.style.cssText = "display:flex; align-items:center; gap:6px; cursor:pointer;";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.className = "native";
      cb.checked = cond.shoreValues.includes(opt.value);
      entries.push({ value: opt.value, cb });
      label.appendChild(cb);
      label.appendChild(document.createTextNode(opt.label));
      list.appendChild(label);
    });
    pickerEl.appendChild(list);

    Dialog.message({
      id: "distributionShores",
      message: pickerEl,
      title: t("Select Shore Proximity"),
      width: "18em",
      buttons: [
        { label: t("Cancel") },
        {
          label: t("Apply"),
          onClick: () => {
            cond.shoreValues = entries.filter(e => e.cb.checked).map(e => e.value);
            onApplied();
          }
        }
      ]
    });
  }

  function buildParamsArea(cond: DistCondition): HTMLElement {
    const container = document.createElement("div");
    container.className = "ded-params";
    const def = FN_DEFS.find(f => f.id === cond.fnId)!;

    if (def.paramType === "none") {
      const span = document.createElement("span");
      span.className = "ded-no-params";
      span.textContent = t("no parameters");
      container.appendChild(span);
    } else if (def.paramType === "number") {
      const wrap = document.createElement("div");
      wrap.className = "ded-num-wrap";
      const input = document.createElement("input");
      input.type = "number";
      input.value = cond.numberVal;
      input.placeholder = def.paramLabel || "value";
      input.className = "ded-num-input";
      input.addEventListener("input", () => {
        cond.numberVal = input.value;
        updateOutput();
      });
      const lbl = document.createElement("span");
      lbl.className = "ded-num-label";
      lbl.textContent = def.paramLabel || "";
      wrap.appendChild(input);
      wrap.appendChild(lbl);
      container.appendChild(wrap);
    } else if (def.paramType === "koppen" || def.paramType === "biome") {
      const isBiome = def.paramType === "biome";
      const openPicker = isBiome ? openBiomePicker : openKoppenPicker;
      const summary = document.createElement("span");
      summary.className = "ded-picker-summary";
      const refreshSummary = () => {
        const picked = isBiome ? cond.biomes.map(getBiomeName) : compressKoppen(cond.koppen);
        summary.textContent = picked.join(", ") || "none";
        if (!isBiome) summary.dataset.tip = picked.map(name => Koppen.getName(name)).join(", ");
      };
      refreshSummary();
      const editBtn = document.createElement("button");
      editBtn.className = "icon-pencil ded-row-edit-btn";
      editBtn.title = t("Click to change");
      editBtn.addEventListener("click", () =>
        openPicker(cond, () => {
          refreshSummary();
          updateOutput();
        })
      );
      const row = document.createElement("div");
      row.className = "ded-picker-row";
      row.appendChild(summary);
      row.appendChild(editBtn);
      container.appendChild(row);
    } else if (def.paramType === "shore") {
      const summary = document.createElement("span");
      summary.className = "ded-picker-summary";
      const refreshShoreSummary = () => {
        if (!cond.shoreValues.length) {
          summary.textContent = t("None");
        } else {
          const LABELS: Record<string, string> = {
            "-2": t("Deep Ocean"),
            "-1": t("Shallow Ocean"),
            "1": t("Coastal Land"),
            "2": t("Near Coast")
          };
          summary.textContent = cond.shoreValues.map(v => LABELS[v] ?? v).join(", ");
        }
      };
      refreshShoreSummary();
      const editBtn = document.createElement("button");
      editBtn.className = "icon-pencil ded-row-edit-btn";
      editBtn.title = t("Select Shore Proximity");
      editBtn.addEventListener("click", () =>
        openShorePicker(cond, () => {
          refreshShoreSummary();
          updateOutput();
        })
      );
      const row = document.createElement("div");
      row.className = "ded-picker-row";
      row.appendChild(summary);
      row.appendChild(editBtn);
      container.appendChild(row);
    } else if (def.paramType === "featureType") {
      const summary = document.createElement("span");
      summary.className = "ded-picker-summary";
      const refreshTypeSummary = () => {
        summary.textContent = cond.typeValues.length ? cond.typeValues.join(", ") : "none";
      };
      refreshTypeSummary();
      const editBtn = document.createElement("button");
      editBtn.className = "icon-pencil ded-row-edit-btn";
      editBtn.title = t("Select Feature Types");
      editBtn.addEventListener("click", () =>
        openFeatureTypePicker(cond, () => {
          refreshTypeSummary();
          updateOutput();
        })
      );
      const row = document.createElement("div");
      row.className = "ded-picker-row";
      row.appendChild(summary);
      row.appendChild(editBtn);
      container.appendChild(row);
    }

    return container;
  }

  function buildConditionRow(cond: DistCondition, groupIdx: number, condIdx: number): HTMLElement {
    const row = document.createElement("div");
    row.className = "ded-cond-row";

    const notLabel = document.createElement("label");
    notLabel.className = "ded-not-label";
    const notCb = document.createElement("input");
    notCb.type = "checkbox";
    notCb.className = "native";
    notCb.checked = cond.negate;
    notCb.title = t("Negate — match cells where this condition is FALSE");
    notCb.addEventListener("change", () => {
      cond.negate = notCb.checked;
      updateOutput();
    });
    notLabel.appendChild(notCb);
    notLabel.appendChild(document.createTextNode("NOT"));
    row.appendChild(notLabel);

    const fnSel = document.createElement("select");
    fnSel.className = "ded-fn-sel";
    FN_DEFS.forEach(def => {
      const opt = document.createElement("option");
      opt.value = def.id;
      opt.textContent = def.label;
      opt.selected = def.id === cond.fnId;
      fnSel.appendChild(opt);
    });

    let paramsArea = buildParamsArea(cond);
    row.appendChild(fnSel);
    row.appendChild(paramsArea);

    fnSel.addEventListener("change", () => {
      cond.fnId = fnSel.value;
      cond.koppen = [];
      cond.biomes = [];
      cond.shoreValues = [];
      cond.typeValues = [];
      const newDef = FN_DEFS.find(f => f.id === cond.fnId);
      cond.numberVal = newDef?.defaultVal ?? "";
      const newParamsArea = buildParamsArea(cond);
      row.replaceChild(newParamsArea, paramsArea);
      paramsArea = newParamsArea;
      updateOutput();
    });

    const removeBtn = document.createElement("button");
    removeBtn.className = "icon-trash-empty ded-remove-btn";
    removeBtn.title = t("Remove");
    removeBtn.addEventListener("click", () => {
      groups[groupIdx].splice(condIdx, 1);
      if (!groups[groupIdx].length) {
        groups.splice(groupIdx, 1);
        if (!groups.length) groups.push([createDefaultCondition()]);
      }
      renderGroupList();
      updateOutput();
    });
    row.appendChild(removeBtn);

    return row;
  }

  function renderGroupList() {
    const groupList = ensureEl<HTMLElement>("distGroupList")!;
    groupList.innerHTML = "";

    groups.forEach((group, groupIdx) => {
      if (groupIdx > 0) {
        const orSep = document.createElement("div");
        orSep.className = "ded-or-sep";
        orSep.textContent = `— ${t("OR")} —`;
        groupList.appendChild(orSep);
      }

      const groupBox = document.createElement("div");
      groupBox.className = "ded-group";

      group.forEach((cond, condIdx) => {
        if (condIdx > 0) {
          const andLabel = document.createElement("div");
          andLabel.className = "ded-and-label";
          andLabel.textContent = t("and").toUpperCase();
          groupBox.appendChild(andLabel);
        }
        groupBox.appendChild(buildConditionRow(cond, groupIdx, condIdx));
      });

      const footer = document.createElement("div");
      footer.className = "ded-group-footer";

      const addCondBtn = document.createElement("button");
      addCondBtn.textContent = `+ ${t("Add condition")}`;
      addCondBtn.addEventListener("click", () => {
        group.push(createDefaultCondition());
        renderGroupList();
        updateOutput();
      });
      footer.appendChild(addCondBtn);

      if (groups.length > 1) {
        const removeGroupBtn = document.createElement("button");
        removeGroupBtn.className = "icon-trash-empty";
        removeGroupBtn.addEventListener("click", () => {
          groups.splice(groupIdx, 1);
          if (!groups.length) groups.push([createDefaultCondition()]);
          renderGroupList();
          updateOutput();
        });
        footer.appendChild(removeGroupBtn);
      }

      groupBox.appendChild(footer);
      groupList.appendChild(groupBox);
    });
  }

  // ---- reference panel ----------------------------------------------------

  const refHtml = FN_DEFS.map(def => {
    const paramSig =
      def.paramType === "none"
        ? ""
        : def.paramType === "koppen"
          ? '"class", ...'
          : def.paramType === "biome"
            ? "id, ..."
            : def.paramType === "shore"
              ? "ring, ..."
              : def.paramType === "featureType"
                ? '"type", ...'
                : "value";
    return /*html*/ `
      <div class="ded-ref-card">
        <code class="ded-ref-code">${def.id}(${paramSig})</code>
        <div class="ded-ref-desc">${def.description}</div>
        ${def.note ? `<div class="ded-ref-note">${def.note}</div>` : ""}
      </div>`;
  }).join("");

  popupEl.innerHTML = /*html*/ `
    <style>
      .ded-wrap            { display:flex; flex-direction:column; gap:8px; height: 60vh; }
      .ded-info            { border:1px solid var(--dark-solid); padding:6px 10px; border-radius:3px; }
      .ded-body            { display:flex; gap:12px; flex:1; overflow:hidden; }

      .ded-builder         { flex:1; display:flex; flex-direction:column; gap:6px; overflow:hidden; min-width:0; }
      .ded-group-footer    { display:flex; justify-content: space-between; margin-top: 6px; }
      .ded-group-list      { flex:1; overflow-y:auto; padding-right:4px; }
      .ded-group           { border:1px solid var(--light-solid); border-radius:4px; padding:6px 8px 8px; margin-bottom:2px; }
      .ded-group-label     { font-weight:bold; color:var(--dark-solid); }
      .ded-or-sep          { text-align:center; font-weight:bold; color:#555; padding:3px 0; letter-spacing:.05em; }
      .ded-and-label       { font-weight:bold; color:#555; padding:3px 0 3px 4px; }
      .ded-cond-row        { display:flex; align-items:flex-start; gap:6px; padding:5px 7px; border:1px solid #d0d0d0; border-radius:3px; }
      .ded-not-label       { display: flex; align-items: center; cursor: pointer; }
      .ded-fn-sel          { flex-shrink:0; min-width:7em; }
      .ded-params          { flex:1; display:flex; flex-direction:column; gap:3px; min-width:12em; }
      .ded-no-params       { color:#aaa; font-style:italic; padding-top:3px; }
      .ded-num-wrap        { display:flex; align-items:center; gap:5px; }
      .ded-num-input       { width:5.5em; }
      .ded-num-label       { color:#555; }
      .ded-picker-row      { display:flex; align-items:center; gap:4px; }
      .ded-row-edit-btn    { align-self:flex-start; }
      .ded-picker-summary  { flex:1; color:#555; }
      .ded-check-label     { display:flex; align-items:center; gap:4px; line-height:1.5; }
      .ded-remove-btn      { flex-shrink:0; align-self:flex-start; }
      .ded-add-or-btn      { align-self:flex-start; }

      .ded-output          { display:flex; align-items:flex-start; gap:6px; flex-shrink:0; padding-top:6px; border-top:1px solid #e0e0e0; }
      .ded-expr            { flex:1; min-width:0; font-family:var(--monospace); overflow-wrap:anywhere; user-select:text; }
      .ded-cell-count      { color:#555; white-space:nowrap; flex-shrink:0; min-width:9em; text-align:right; }
      .ded-human-preview   { color:#555; min-height:1.2em; margin-top:3px; }

      .ded-ref             { width:16em; flex-shrink:0; border-left:1px solid var(--light-solid); padding-left:10px; overflow-y:auto; }
      .ded-ref-title       { font-weight:bold; color:var(--dark-solid); position:sticky; top:0; z-index:1; padding-bottom:4px; margin-bottom:5px; border-bottom:1px solid #e8e8e8; background:var(--bg-dialogs, rgb(250 250 250)); }
      .ded-ref-card        { margin-bottom:7px; padding:5px 7px; border:1px solid #e4e4e4; border-radius:3px; }
      .ded-ref-code        { color:var(--dark-solid); font-weight:bold; }
      .ded-ref-desc        { color:#555; margin-top:2px; }
      .ded-ref-note        { color:#555; margin-top:2px; font-style:italic; }
    </style>

    <div class="ded-wrap">
      <div class="ded-info">
        ${t("Where the good is produced; empty if only made")}
      </div>
      <div class="ded-body">
        <div class="ded-builder">
          <div id="distGroupList" class="ded-group-list"></div>
          <button id="distAddGroup" class="ded-add-or-btn">+ ${t("Add OR group")}</button>
          <div class="ded-output">
            <code id="distExprOutput" class="ded-expr"></code>
            <span id="distCellCount" class="ded-cell-count"></span>
          </div>
          <div id="distHumanPreview" class="ded-human-preview"></div>
        </div>
        <div class="ded-ref">
          <div class="ded-ref-title">${t("Function Reference")}</div>
          ${refHtml}
        </div>
      </div>
    </div>
  `;

  // the builder looks its elements up by id: they must be in the page first
  Dialog.message({
    id: "distributionEditor",
    message: popupEl,
    title: t("Distribution Editor"),
    width: "60em",
    resizable: true,
    buttons: [
      { label: t("Cancel") },
      {
        label: t("Apply"),
        onClick: () => {
          const expr = generateExpression();
          onApply(expr);
        }
      }
    ]
  });

  renderGroupList();
  updateOutput();

  ensureEl<HTMLButtonElement>("distAddGroup").addEventListener("click", () => {
    groups.push([createDefaultCondition()]);
    renderGroupList();
    updateOutput();
  });
}

function splitTopLevel(expr: string, sep: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < expr.length; i++) {
    if (expr[i] === "(") depth++;
    else if (expr[i] === ")") depth--;
    else if (depth === 0 && expr.startsWith(sep, i)) {
      parts.push(expr.slice(start, i).trim());
      i += sep.length - 1;
      start = i + 1;
    }
  }
  parts.push(expr.slice(start).trim());
  return parts.filter(Boolean);
}

function stripOuterParens(s: string): string {
  if (!s.startsWith("(") || !s.endsWith(")")) return s;
  let depth = 0;
  for (let i = 0; i < s.length - 1; i++) {
    if (s[i] === "(") depth++;
    else if (s[i] === ")") {
      if (--depth === 0) return s; // closing paren found before the last char — don't strip
    }
  }
  return s.slice(1, -1).trim();
}

function parseConditionStr(s: string): DistCondition | null {
  let rest = s.trim();
  let negate = false;
  if (rest.startsWith("!")) {
    negate = true;
    rest = rest.slice(1).trim();
  }

  const m = rest.match(/^(\w+)\(([^)]*)\)$/);
  if (!m) return null;
  const [, fnId, rawArgs] = m;
  if (!FN_DEFS.find(f => f.id === fnId)) return null;

  const cond = createDefaultCondition();
  cond.fnId = fnId;
  cond.negate = negate;

  const args = rawArgs
    .split(",")
    .map(a => a.trim())
    .filter(Boolean);
  const def = FN_DEFS.find(f => f.id === fnId)!;

  switch (def.paramType) {
    case "number":
      cond.numberVal = args[0] ?? "";
      break;
    case "koppen":
      cond.koppen = expandKoppen(args.map(a => a.replace(/['"]/g, "")));
      break;
    case "biome":
      cond.biomes = args.map(Number);
      break;
    case "shore":
      cond.shoreValues = args;
      break;
    case "featureType":
      cond.typeValues = args.map(a => a.replace(/['"]/g, ""));
      break;
    case "none":
      break;
  }
  return cond;
}

/** The expression as the builder's OR of ANDs; a nested OR multiplies out. Null if anything else */
export function parseExpression(expr: string): DistCondition[][] | null {
  if (!expr) return null;

  const groups: DistCondition[][] = [];
  for (const orPart of splitTopLevel(stripOuterParens(expr.trim()), " || ")) {
    let alternatives: DistCondition[][] = [[]];
    for (const andPart of splitTopLevel(orPart, " && ")) {
      const part = andPart.trim();
      const cond = parseConditionStr(part);
      const inner = stripOuterParens(part);
      const nested = cond ? [[cond]] : inner !== part ? parseExpression(inner) : null;
      if (!nested) return null;
      alternatives = alternatives.flatMap(left => nested.map(right => [...left, ...right]));
    }
    groups.push(...alternatives);
  }
  return groups.length ? groups : null;
}

export function interpretDistribution(dist: string): string {
  if (!dist) return "";
  const compound = /&&|\|\|/.test(dist);
  const anyOf = (items: string[]) => {
    const text = new Intl.ListFormat(Catalog.language, { type: "disjunction" }).format(items);
    return compound && items.length > 1 ? `(${text})` : text;
  };
  const args = (raw: string) => raw.split(",").map(arg => arg.trim().replace(/["']/g, ""));
  const SHORE_LABELS: Record<string, string> = {
    "-2": t("Deep Ocean"),
    "-1": t("Shallow Ocean"),
    "1": t("Coastal Land"),
    "2": t("Near Coast Land")
  };

  return dist
    .replace(/!\s*elevation\([^)]*\)/g, t("favors lower cells"))
    .replace(/!\s*habitability\([^)]*\)/g, t("favors less habitable cells"))
    .replace(/\s*&&\s*/g, ` ${t("AND")} `)
    .replace(/\s*\|\|\s*/g, ` ${t("OR")} `)
    .replace(/!\s*/g, `${t("NOT")} `)
    .replace(/koppen\(([^)]+)\)/g, (_, raw) => anyOf(args(raw).map(name => Koppen.getName(name))))
    .replace(/biome\(([^)]+)\)/g, (_, raw) => anyOf(args(raw).map(id => getBiomeName(+id))))
    .replace(/minHeight\((-?\d+(?:\.\d+)?)\)/g, (_, h) =>
      +h === 20 ? t("land") : t("height {{- height}} or above", { height: getHeight(+h) })
    )
    .replace(/maxHeight\((-?\d+(?:\.\d+)?)\)/g, (_, h) =>
      +h === 19 ? t("water") : t("height {{- height}} or below", { height: getHeight(+h) })
    )
    .replace(/minTemp\((-?\d+(?:\.\d+)?)\)/g, (_, temp) =>
      t("temperature {{- temperature}} or above", { temperature: convertTemperature(+temp) })
    )
    .replace(/maxTemp\((-?\d+(?:\.\d+)?)\)/g, (_, temp) =>
      t("temperature {{- temperature}} or below", { temperature: convertTemperature(+temp) })
    )
    .replace(/minPrec\((\d+(?:\.\d+)?)\)/g, (_, mm) =>
      t("precipitation {{- precipitation}} or above", { precipitation: `${mm} mm` })
    )
    .replace(/maxPrec\((\d+(?:\.\d+)?)\)/g, (_, mm) =>
      t("precipitation {{- precipitation}} or below", { precipitation: `${mm} mm` })
    )
    .replace(/shore\(([^)]+)\)/g, (_, raw) => anyOf(args(raw).map(ring => SHORE_LABELS[ring] ?? ring)))
    .replace(/type\(([^)]+)\)/g, (_, raw) =>
      anyOf(args(raw).map(type => FEATURE_TYPE_OPTIONS.find(option => option.value === type)?.label ?? type))
    )
    .replace(/river\([^)]*\)/g, t("with a river"))
    .replace(/minPop\((\d+(?:\.\d+)?)\)/g, (_, points) => t("rural population at least {{points}}", { points }))
    .replace(/maxPop\((\d+(?:\.\d+)?)\)/g, (_, points) => t("rural population at most {{points}}", { points }))
    .replace(/minHabitability\((\d+)\)/g, (_, n) => t("habitability at least {{percent}}%", { percent: n }))
    .replace(/habitability\([^)]*\)/g, t("favors more habitable cells"))
    .replace(/elevation\([^)]*\)/g, t("favors higher elevated cells"))
    .replace(/nth\((\d+)\)/g, (_, n) => t("one in {{n}} cells", { n }))
    .replace(/random\((\d+)\)/g, (_, n) => t("{{percent}}% chance", { percent: n }))
    .replace(/\s+/g, " ")
    .trim();
}

function countMatchingCells(distribution: string): string {
  if (!distribution) return "";
  let cells = 0;

  try {
    let current = 0;
    const methods = Goods.getMethods(() => current);
    const allMethods = `{${Object.keys(methods).join(", ")}}`;
    const spread = new Function(allMethods, `return ${distribution}`);
    for (const cellId of pack.cells.i) {
      current = cellId;
      if (spread(methods)) cells++;
    }
  } catch {
    return "invalid";
  }

  return `${t("Cells")}: ${cells.toLocaleString()} (${rn((cells / pack.cells.i.length) * 100, 1)}%)`;
}

export const DistributionEditor = { open };
