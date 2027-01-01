import { Controllers } from "@/controllers";
import { PREVIEW_STYLE_LABELS } from "@/data/id-labels";
import type { KoppenClass } from "@/data/koppen";
import { Labels } from "@/model/annotations/labels-generator";
import { Options } from "@/model/options/options-model";
import { BurgPreview, PREVIEW_GENERATORS } from "@/model/political/burg-preview/burg-preview";
import { Burgs } from "@/model/political/burgs-generator";
import { Layers } from "@/renderers/layers/layers";
import { StylePresetsService } from "@/services/style-presets";
import type { BurgGroup } from "@/types/burg-groups";
import { Dialog } from "@/ui/dialog/dialog";
import { refreshEditors } from "@/ui/dialog/dialog-helpers";
import { pickKoppen } from "@/ui/dialog/koppen-picker";
import { type LimitationItem, pickLimitation } from "@/ui/dialog/limitation-picker";
import { toast } from "@/ui/toasts";
import { sentences, t } from "@/utils/i18n";
import { ensureEl } from "@/utils/node-utils";
import { isValidJSON } from "@/utils/string-utils";

const GROUP_NAME_REGEXP = /^[\p{L}_][\p{L}\p{N}_-]*$/u;

function editBurgGroups(): void {
  if (options.app.mode) return;
  Dialog.closeAll(".stable");
  renderDialog();

  Dialog.open("burgGroupsEditor", {
    title: t("Configure burg groups"),
    position: { my: "center", at: "center", of: "svg" },
    onClose: closeBurgGroupsEditor,
    buttons: [
      {
        label: t("Apply"),
        onClick: () => {
          ensureEl<HTMLFormElement>("burgGroupsForm").requestSubmit();
        }
      },
      {
        label: t("Add"),
        onClick: () => {
          const maxOrder = Math.max(0, ...options.map.burgs.groups.map(({ order }) => order));
          const group: BurgGroup = { name: "", order: maxOrder + 1, active: true };
          ensureEl("burgGroupsBody").insertAdjacentHTML("beforeend", createRow(group));
        }
      },
      {
        label: t("Restore"),
        onClick: () => {
          // restore the form only, the changes are applied on Apply, so Cancel still discards them
          addRows(Burgs.getDefaultGroups());
        }
      },
      {
        label: t("Cancel"),
        onClick: () => {
          Dialog.close("burgGroupsEditor");
        }
      }
    ]
  });
}

function renderDialog(): void {
  Dialog.destroy("burgGroupsEditor");

  const html = /* html */ `<div id="burgGroupsEditor" class="dialog stable">
    <form id="burgGroupsForm">
      <table class="table">
        <thead>
          <tr>
            <th data-tip="${t("Rendering order: higher values are rendered on top")}">${t("Order")}</th>
            <th data-tip="${t("Group name")}">${t("Name")}</th>
            <th data-tip="${t("Burg preview generator")}">${t("Preview generator")}</th>
            <th>${t("Preview style")}</th>
            <th data-tip="${t("Set min and max population constraint in population points (see the multiplier in Units Editor)")}" colspan="3">${t("Population")}</th>
            <th data-tip="${t("Select allowed Köppen classes")}">${t("Köppen")}</th>
            <th data-tip="${t("Select allowed states")}">${t("States")}</th>
            <th data-tip="${t("Select allowed cultures")}">${t("Cultures")}</th>
            <th data-tip="${t("Select allowed religions")}">${t("Religions")}</th>
            <th data-tip="${t("Select allowed features")}">${t("Features", { context: "burg" })}</th>
            <th data-tip="${t("Number of burgs in group")}">${t("Count")}</th>
            <th data-tip="${t("Activate/deactivate group")}">${t("Active")}</th>
            <th data-tip="${t("Select group to be assigned if burg doesn't pass the criteria for other groups")}">
              ${t("Default")}
            </th>
          </tr>
        </thead>
        <tbody id="burgGroupsBody"></tbody>
      </table>
    </form>
    <div style="padding: 0.5em 0; font-style: italic;">
      ${t("Burg population is calculated as {{formula}}, see the {{- editor}}.", {
        formula: "value * population_point * urbanization_rate",
        editor: `<a style="text-decoration: underline;" id="burgGroupsUnitsEditorLink">${t("Units Editor")}</a>`
      })}
      <br>${t(
        "Applying changes reclassifies Burgs, but label groups are not affected. Reconcile label groups in {{- configurator}}.",
        {
          configurator: `<a id="burgGroupsLabelGroupsLink" style="text-decoration: underline;">${t("Label Group Configurator")}</a>`
        }
      )}
    </div>
  </div>`;

  ensureEl("dialogs").insertAdjacentHTML("beforeend", html);

  addRows();
  const initialRules = groupRules(readGroups());
  const form = ensureEl("burgGroupsForm");
  form.addEventListener("change", event => {
    const select = event.target as HTMLSelectElement;
    if (select.name === "preview")
      select.closest("tr")!.querySelector(".previewStyle")!.innerHTML = styleControls(select.value);
    validateForm();
  });
  form.addEventListener("submit", event => submitForm(event, initialRules));
  ensureEl("burgGroupsBody").addEventListener("click", (ev: Event) => {
    const el = ev.target as HTMLElement;
    const row = el.closest("tr");
    if (!row) return;

    if (el.getAttribute("name") === "applyPreviewStyle") return applyPreviewStyle(row);
    if (el.getAttribute("name") === "koppen") return selectKoppen(el);
    if (el.getAttribute("name") === "states") return selectLimitation(el, pack.states);
    if (el.getAttribute("name") === "cultures") return selectLimitation(el, pack.cultures);
    if (el.getAttribute("name") === "religions") return selectLimitation(el, pack.religions);
    if (el.getAttribute("name") === "features") return selectFeaturesLimitation(el);
    if (el.getAttribute("name") === "up") {
      const prev = row.previousElementSibling;
      if (prev) row.parentNode!.insertBefore(row, prev);
      return;
    }
    if (el.getAttribute("name") === "down") {
      const next = row.nextElementSibling;
      if (next) row.parentNode!.insertBefore(next, row);
      return;
    }
    if (el.getAttribute("name") === "remove") return removeRow(row);
  });
  ensureEl("burgGroupsUnitsEditorLink").addEventListener("click", () => Controllers.UnitsEditor.open());
  ensureEl("burgGroupsLabelGroupsLink").addEventListener("click", () => Controllers.LabelGroupsConfigurator.open());
}

function closeBurgGroupsEditor(): void {
  Dialog.destroy("burgGroupsEditor");
}

function addRows(groups: BurgGroup[] = options.map.burgs.groups): void {
  const rows = groups.map(createRow);
  ensureEl("burgGroupsBody").innerHTML = rows.join("");
}

function createRow(group: BurgGroup): string {
  const count = pack.burgs.filter(burg => !burg.removed && burg.group === group.name).length;
  // prettier-ignore
  return /* html */ `<tr name="${group.name}">
      <td data-tip="${t("Rendering order: higher values are rendered on top")}"><input type="number" name="order" min="1" max="999" step="1" required value="${group.order || ""}" /></td>
      <td data-tip="${sentences(t("Group name"), t("Must start with a letter or underscore, followed by letters, digits, underscores, or dashes"), t("Spaces are not allowed"))}"><input type="text" name="name" value="${group.name}" required /></td>
      <td data-tip="${t("Burg preview generator")}">
        <select name="preview">
          <option value="">${t("No")}</option>
          ${Object.entries(PREVIEW_GENERATORS)
            .map(([id, { name }]) => `<option value="${id}" ${group.preview === id ? "selected" : ""}>${name}</option>`)
            .join("")}
        </select>
      </td>
      <td class="previewStyle" style="white-space: nowrap">${styleControls(group.preview, group.previewStyle)}</td>
      <td data-tip="${t("Set min and max population constraint in population points (see the multiplier in Units Editor)")}"><input type="number" name="min" min="0" step="any" value="${group.min || ""}" /></td>
      <td data-tip="${t("Set min and max population constraint in population points (see the multiplier in Units Editor)")}"><input type="number" name="max" min="0" step="any" value="${group.max || ""}" /></td>
      <td data-tip="${t("Set population percentile: 0-100, where 90 means the burg must have a population higher than 90% of all burgs")}"><input type="number" name="percentile" min="0" max="100" step="any" value="${group.percentile || ""}" /></td>
      <td data-tip="${t("Select allowed Köppen classes")}">
        <input type="hidden" name="koppen" value="${group.koppen || ""}">
        <button type="button" style="width: 100%" name="koppen">${group.koppen ? t("Some") : t("All")}</button>
      </td>
      <td data-tip="${t("Select allowed states")}">
        <input type="hidden" name="states" value="${group.states || ""}">
        <button type="button" style="width: 100%" name="states">${group.states ? t("Some") : t("All")}</button>
      </td>
      <td data-tip="${t("Select allowed cultures")}">
        <input type="hidden" name="cultures" value="${group.cultures || ""}">
        <button type="button" style="width: 100%" name="cultures">${group.cultures ? t("Some") : t("All")}</button>
      </td>
      <td data-tip="${t("Select allowed religions")}">
        <input type="hidden" name="religions" value="${group.religions || ""}">
        <button type="button" style="width: 100%" name="religions">${group.religions ? t("Some") : t("All")}</button>
      </td>
      <td data-tip="${t("Select allowed features")}" >
        <input type="hidden" name="features" value='${JSON.stringify(group.features || {})}'>
        <button type="button" style="width: 100%" name="features">${Object.keys(group.features || {}).length ? t("Some") : t("Any")}</button>
      </td>
      <td data-tip="${t("Number of burgs in group")}">${count}</td>
      <td data-tip="${t("Activate/deactivate group")}"><input type="checkbox" name="active" class="native" ${group.active && "checked"} /></td>
      <td data-tip="${t("Select group to be assigned if other groups are not passed")}"><input type="radio" name="isDefault" ${group.isDefault && "checked"}></td>
      <td data-tip="${t("Assignment order: move group up or down")}"><button type="button" style="width: 100%" name="up" class="icon-up-big"></button></td>
      <td data-tip="${t("Assignment order: move group up or down")}"><button type="button" style="width: 100%" name="down" class="icon-down-big"></button></td>
      <td data-tip="${t("Remove")}"><button type="button" style="width: 100%" name="remove" class="icon-trash"></button></td>
    </tr>`;
}

function styleControls(preview = "", style?: string): string {
  const styles = PREVIEW_GENERATORS[preview]?.styles;
  const disabled = styles ? "" : "disabled";
  const apply = t("Apply this style to all groups using the same preview generator");
  return /* html */ `<select name="previewStyle" aria-label="${t("Preview style")}" style="width: 10em" ${disabled}>
    ${
      styles
        ?.map(id => `<option value="${id}" ${id === style ? "selected" : ""}>${PREVIEW_STYLE_LABELS[id]}</option>`)
        .join("") ?? '<option value="">—</option>'
    }
  </select>
  <button type="button" class="icon-clone" name="applyPreviewStyle" data-tip="${apply}" aria-label="${apply}" ${disabled}></button>`;
}

function previewSelects(row: Element) {
  const generator = row.querySelector<HTMLSelectElement>('select[name="preview"]')!;
  const style = row.querySelector<HTMLSelectElement>('select[name="previewStyle"]')!;
  return { generator, style };
}

function applyPreviewStyle(row: HTMLTableRowElement): void {
  const source = previewSelects(row);
  for (const target of ensureEl<HTMLTableSectionElement>("burgGroupsBody").rows) {
    const { generator, style } = previewSelects(target);
    if (generator.value === source.generator.value) style.value = source.style.value;
  }
}

function selectLimitation(el: HTMLElement, items: LimitationItem[]): void {
  const input = el.previousElementSibling as HTMLInputElement;
  pickLimitation({
    title: t("Limit group"),
    heading: t("Limit group by {{feature}}", { feature: el.getAttribute("name") }),
    items,
    allowed: input.value ? input.value.split(",").map(Number) : [],
    onApply: allowed => {
      input.value = allowed.join(",");
      el.innerHTML = allowed.length ? t("Some") : t("All");
    }
  });
}

function selectKoppen(el: HTMLElement): void {
  const input = el.previousElementSibling as HTMLInputElement;
  pickKoppen({
    title: t("Limit group"),
    heading: t("Limit group by {{feature}}", { feature: "Köppen" }),
    allowed: input.value ? (input.value.split(",") as KoppenClass[]) : [],
    onApply: codes => {
      input.value = codes.join(",");
      el.innerHTML = codes.length ? t("Some") : t("All");
    }
  });
}

function selectFeaturesLimitation(el: HTMLElement): void {
  const value = (el.previousElementSibling as HTMLInputElement).value;
  const initial: Record<string, boolean> = value ? JSON.parse(value) : {};

  const features = [
    { name: "capital", icon: "icon-star" },
    { name: "port", icon: "icon-anchor" },
    { name: "citadel", icon: "icon-chess-rook" },
    { name: "walls", icon: "icon-fort-awesome" },
    { name: "plaza", icon: "icon-store" },
    { name: "temple", icon: "icon-chess-bishop" },
    { name: "shanty", icon: "icon-campground" }
  ];

  const rows = features.map(
    // prettier-ignore
    ({ name, icon }) => /* html */ `
        <tr data-tip="${t("Select limitation for burg feature: {{feature}}", { feature: name })}">
          <td>
            <span class="${icon}"></span>
            <span style="margin-left:.2em">${name}</span>
          </td>
          <td>
            <input type="radio" name="${name}" value="true" ${initial[name] === true ? "checked" : ""} style="margin:0" >
          </td>
          <td>
            <input type="radio" name="${name}" value="false" ${initial[name] === false ? "checked" : ""} style="margin:0">
          </td>
          <td>
            <input type="radio" name="${name}" value="undefined" ${initial[name] === undefined ? "checked" : ""} style="margin:0">
          </td>
        </tr>`
  );

  Dialog.message({
    message: /* html */ `
      <form id="featuresLimitationForm">
        <table>
          <thead style="font-weight:bold">
            <td style="width:6em">${t("Features", { context: "burg" })}</td>
            <td style="width:3em">${t("True")}</td>
            <td style="width:3em">${t("False")}</td>
            <td style="width:3em">${t("Any")}</td>
          </thead>
          <tbody>
            ${rows.join("")}
          </tbody>
        </table>
      </form>`,
    width: "fit-content",
    title: t("Limit group by features"),
    buttons: [
      {
        label: t("Apply"),
        onClick: () => {
          const form = ensureEl<HTMLFormElement>("featuresLimitationForm");
          const values = features.reduce<Record<string, boolean>>((acc, { name }) => {
            const featureValue = (form[name] as RadioNodeList).value;
            if (featureValue !== "undefined") acc[name] = featureValue === "true";
            return acc;
          }, {});

          (el.previousElementSibling as HTMLInputElement).value = JSON.stringify(values);
          el.innerHTML = Object.keys(values).length ? t("Some") : t("Any");
        }
      },
      { label: t("Cancel") }
    ]
  });
}

function removeRow(row: HTMLElement): void {
  const rows = ensureEl("burgGroupsBody").children;
  if (rows.length < 2) {
    toast(t("At least one group should be defined"), "error");
    return;
  }

  Dialog.confirm({
    title: t("Remove"),
    message: `${t("Are you sure you want to remove the group?")}<br>${t("This WON'T change the burgs unless the changes are applied")}`,
    confirm: t("Remove"),
    onConfirm: () => {
      row.remove();
      validateForm();
    }
  });
}

function validateForm(): boolean {
  const form = ensureEl<HTMLFormElement>("burgGroupsForm");

  const nameField = form.elements.namedItem("name") as HTMLInputElement & RadioNodeList;
  if (nameField.length) {
    const names = Array.from(nameField).map(input => (input as HTMLInputElement).value);
    (nameField as unknown as NodeListOf<HTMLInputElement>).forEach(nameInput => {
      const value = nameInput.value;
      const isFormatValid = GROUP_NAME_REGEXP.test(value);
      const isUnique = names.filter(n => n === value).length === 1;
      const message = !isFormatValid
        ? t(
            "Group name must start with a letter or underscore and then contain only letters, digits, underscores, or dashes"
          )
        : !isUnique
          ? t("Group name should be unique")
          : "";
      nameInput.setCustomValidity(message);
    });
  } else {
    const value = nameField.value;
    const isFormatValid = GROUP_NAME_REGEXP.test(value);
    const message = isFormatValid
      ? ""
      : t(
          "Group name must start with a letter or underscore and then contain only letters, digits, underscores, or dashes"
        );
    nameField.setCustomValidity(message);
  }

  const activeField = form.elements.namedItem("active") as HTMLInputElement & RadioNodeList;
  if (activeField.length) {
    const active = Array.from(activeField).map(input => (input as HTMLInputElement).checked);
    (activeField[0] as HTMLInputElement).setCustomValidity(
      active.includes(true) ? "" : t("At least one group should be active")
    );
  } else {
    activeField.setCustomValidity(activeField.checked ? "" : t("At least one group should be active"));
  }

  const isDefaultField = form.elements.namedItem("isDefault") as HTMLInputElement & RadioNodeList;
  if (isDefaultField.length) {
    const checked = Array.from(isDefaultField).map(input => (input as HTMLInputElement).checked);
    (isDefaultField[0] as HTMLInputElement).setCustomValidity(
      checked.includes(true) ? "" : t("At least one group should be default")
    );
  } else {
    isDefaultField.setCustomValidity(isDefaultField.checked ? "" : t("At least one group should be default"));
  }

  const isValid = form.checkValidity();
  if (!isValid) form.reportValidity();
  return isValid;
}

function rowToGroup(row: Element): BurgGroup {
  const { generator, style } = previewSelects(row);
  const input = (name: string) => row.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;

  // empty and zero numeric constraints mean "no constraint"
  const getConstraint = (name: string) => {
    const value = input(name).valueAsNumber;
    return Number.isNaN(value) || value === 0 ? undefined : value;
  };

  // limitation inputs keep the allowed ids as a comma-separated list, empty value means "all allowed"
  const getLimitation = (name: string) => {
    const value = input(name).value;
    return value ? value.split(",").map(Number) : undefined;
  };

  return {
    name: input("name").value,
    order: input("order").valueAsNumber,
    active: input("active").checked,
    isDefault: input("isDefault").checked,
    preview: generator.value || undefined,
    previewStyle: style.value || undefined,
    min: getConstraint("min"),
    max: getConstraint("max"),
    percentile: getConstraint("percentile"),
    features: getFeatures(input("features").value),
    koppen: (input("koppen").value.split(",").filter(Boolean) as KoppenClass[]).length
      ? (input("koppen").value.split(",") as KoppenClass[])
      : undefined,
    states: getLimitation("states"),
    cultures: getLimitation("cultures"),
    religions: getLimitation("religions")
  };
}

function getFeatures(value: string): Record<string, boolean> | undefined {
  if (!isValidJSON(value)) return undefined;
  const features: Record<string, boolean> = JSON.parse(value);
  return Object.keys(features).length ? features : undefined;
}

function readGroups(): BurgGroup[] {
  return Array.from(ensureEl("burgGroupsBody").children, rowToGroup);
}

function groupRules(groups: BurgGroup[]): string {
  return JSON.stringify(groups.map(({ preview, previewStyle, ...rules }) => rules));
}

function submitForm(event: Event, initialRules: string): void {
  event.preventDefault();
  if (!validateForm()) return;

  const groups = readGroups();
  if (!groups.length) {
    toast(t("At least one group should be defined"), "error");
    return;
  }

  // a change of previews alone leaves manually assigned burgs and labels as they are
  const previewsChanged = groups.some(({ preview, previewStyle }, i) => {
    const current = options.map.burgs.groups[i];
    return preview !== current?.preview || previewStyle !== BurgPreview.getStyle(current);
  });
  const onlyPreviews = previewsChanged && groupRules(groups) === initialRules;

  options.map.burgs.groups = groups;
  Options.save(); // the set is this map's, and what the next map starts from

  if (onlyPreviews) Dialog.refresh("burgEditor");
  else reassignBurgs();

  Dialog.close("burgGroupsEditor");
}

/** Put burgs to new groups */
function reassignBurgs(): void {
  const validBurgs = pack.burgs.filter(b => b.i && !b.removed);
  const populations = validBurgs.map(b => b.population!).sort((a, b) => a - b);
  validBurgs.forEach(burg => void Burgs.defineGroup(burg, populations));
  Labels.ensureBurgLabelGroups();
  StylePresetsService.ensureGroupStyles(); // label and icon styles for new groups

  Layers.draw("burgIcons");
  Layers.draw("labels");
  refreshEditors();
}

export const BurgGroupEditor = { open: editBurgGroups };
