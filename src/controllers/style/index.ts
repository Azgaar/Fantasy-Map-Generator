// The Style tab's editor
import "@/ui/elements/slider-input";
import { range } from "d3";
import type { z } from "zod";
import { Controllers } from "@/controllers";
import { VIGNETTE_PRESET_LABELS } from "@/data/id-labels";
import { layerLabel } from "@/data/layer-labels";
import { VIGNETTE_PRESETS } from "@/data/vignette-presets";
import { Options } from "@/model/options/options-model";
import { Dates } from "@/model/story/dates";
import { styleMeta, stylesSchema } from "@/model/styles/styles-schema";
import { ClimateDisplay } from "@/renderers/climate-display";
import { applyVignetteOptions } from "@/renderers/layers/draw-vignette";
import { type LayerId, Layers } from "@/renderers/layers/layers";
import { StyleWriter } from "@/renderers/style-writer";
import { StylePresetsService } from "@/services/style-presets";
import type { CompassRose, FrameStyle, StyleElement, StyleSelection } from "@/types/styles";
import { App } from "@/ui/app-commands";
import { Dialog } from "@/ui/dialog/dialog";
import { Camera } from "@/ui/map/camera";
import { t } from "@/utils/i18n";
import { ensureEl, findEl, htmlEl } from "@/utils/node-utils";
import { deepMerge, getPath } from "@/utils/object-utils";
import { Baseline } from "./baseline";
import { getRandomRose } from "./compasses";
import { CUSTOM_CONTROLS, fontSample, pickButton, updateGridSizeReadout } from "./controls";
import {
  COMPASS_LOOKS,
  destroyControlDialogs,
  ElementsDialog,
  FRAME_LOOKS,
  LookSelector,
  PresetSelector
} from "./dialogs";
import { runEffect } from "./effects";
import { type GroupEntry, groupEntriesFor, hasGroups, listElements } from "./elements";
import { getFrameStyle, getRandomFrame } from "./frames";
import { cardPreview, NEUTRAL, type PreviewValues, sampleColor } from "./preview";
import { type FieldSpec, row, SchemaForm, STANDARD_CONTROLS } from "./schema-form";

class StyleEditorController {
  private wired = false;
  private glowTimer?: number;
  private baselineName = "";
  private current?: Resolved;
  private layer?: Resolved; // the element's own node, shown above the group the form edits
  // the two forms live in boxes that outlive every render, so a decoration's listeners never stack
  private readonly layerBox = document.createElement("div");
  private readonly nodeBox = document.createElement("div");
  private readonly layerDecoration = new FormDecoration(this.layerBox, (relative, value) => {
    this.change(relative, value, this.layer);
    this.refresh();
  });
  private readonly decoration = new FormDecoration(this.nodeBox, (relative, value) => {
    this.change(relative, value);
    this.refresh();
  });
  private readonly elementsDialog: ElementsDialog;
  private readonly presetsDialog = new PresetSelector();
  private readonly framesDialog = new LookSelector(FRAME_LOOKS, preset => this.setFrame(preset));
  private readonly compassesDialog = new LookSelector(COMPASS_LOOKS, preset => this.setRose(preset));

  constructor() {
    this.elementsDialog = new ElementsDialog(
      () => ({ element: this.elementSelect.value as StyleElement, group: this.groupSelect.value }),
      (element, group) => this.open(element, group)
    );
  }

  private get elementSelect(): HTMLSelectElement {
    return ensureEl("styleElementSelect");
  }

  private get groupSelect(): HTMLSelectElement {
    return ensureEl("styleGroupSelect");
  }

  /** Show the editor for an element (and a group); with no arguments, whatever is selected */
  open(element?: string, group?: string): void {
    this.wire();
    if (element) {
      this.elementSelect.value = element;
      if (group) this.groupSelect.replaceChildren(new Option(group, group, true, true));
      else this.groupSelect.replaceChildren();
    }
    const wasActive = findEl("styleTab")?.classList.contains("active");
    App.openTab("styleTab"); // opens the editor through selectTab when the tab was not active
    if (wasActive) this.render();
    if (element) this.glow(Boolean(group));
  }

  /** Re-render the current selection from the store, e.g. after a preset change */
  refresh(reloadBaseline = false): void {
    if (!this.wired || !findEl("styleForm")) return;
    if (reloadBaseline) this.baselineName = ""; // a custom preset may have been re-saved under the same name
    this.render();
  }

  /** Empty the form and drop what the controls and the tab opened; called when the tab is left */
  close(): void {
    findEl("styleForm")?.replaceChildren();
    this.detach();
    this.current = undefined;
    destroyControlDialogs();
    this.elementsDialog.close();
    this.presetsDialog.close();
    this.framesDialog.close();
    this.compassesDialog.close();
  }

  private wire(): void {
    if (this.wired) return;
    this.wired = true;
    this.elementSelect.replaceChildren(...listElements().map(({ id, label }) => new Option(label, id)));
    this.elementSelect.value = "states";
    this.elementSelect.addEventListener("change", () => this.open(this.elementSelect.value as StyleElement));
    this.groupSelect.addEventListener("change", () => this.render());
    ensureEl("styleElementTreeButton").addEventListener("click", () => this.elementsDialog.open());
    ensureEl("stylePreset").addEventListener("click", () => this.presetsDialog.open());
    ensureEl("addStyleButton").addEventListener("click", () => void Controllers.StylePresetsEditor.openSaver());
  }

  private syncPresetLabel(): void {
    const label = document.createElement("span");
    label.textContent = StylePresetsService.displayName(StylePresetsService.current());
    ensureEl("stylePreset").replaceChildren(label);
  }

  // the marks compare with the current preset; until it is loaded the form renders plain, then gets decorated
  private ensureBaseline(): void {
    const name = StylePresetsService.current();
    if (name === this.baselineName) return;
    this.baselineName = name;
    this.setBaseline(undefined);
    void Baseline.load(name).then(loaded => {
      if (this.baselineName !== name) return;
      this.setBaseline(loaded);
    });
  }

  private render(): void {
    this.syncPresetLabel();
    this.ensureBaseline();
    this.renderForm(this.selection());
    this.elementsDialog.refresh();
    this.presetsDialog.refresh();
    this.framesDialog.refresh();
    this.compassesDialog.refresh();
  }

  // the group list comes first: it settles which store node the form reads
  private selection(): Resolved {
    const sel = this.resolve(this.elementSelect.value as StyleElement, this.groupSelect.value);
    const select = this.groupSelect;
    const row = select.closest<HTMLElement>(".group-row") ?? select;
    row.style.display = sel.entries ? "" : "none";
    select.replaceChildren(
      ...(sel.entries ?? []).map(
        entry => new Option(entry.count ? `${entry.label} (${entry.count})` : entry.label, entry.id)
      )
    );
    if (sel.group) select.value = sel.group;
    return sel;
  }

  /** The store node, schema and group list a selection addresses; a group that is gone falls back to the first */
  private resolve(element: StyleElement, wanted?: string): Resolved {
    const layer = Layers.has(element) ? (element as LayerId) : undefined;

    if (!hasGroups(element)) {
      const schema = stylesSchema.shape[element];
      return { element, layer, path: [element], schema, value: styles[element] };
    }

    const entries = groupEntriesFor(element);
    const group = entries.some(entry => entry.id === wanted) ? wanted! : (entries[0]?.id ?? "");
    const record = (stylesSchema.shape[element] as z.ZodObject).shape.groups as z.ZodRecord;
    const schema = record.valueType as z.ZodObject;
    const value = (styles[element] as { groups: Record<string, object> }).groups[group];
    return { element, group, layer, path: [element, "groups", group], schema, value, entries };
  }

  /** A grouped element's own attrs and options, the values all its groups share; undefined when it has none */
  private layerOf(sel: Resolved): Resolved | undefined {
    if (!sel.group) return undefined;
    const schema = (stylesSchema.shape[sel.element] as z.ZodObject).omit({ groups: true });
    if (!Object.keys(schema.shape).length) return undefined;
    return { element: sel.element, layer: sel.layer, path: [sel.element], schema, value: styles[sel.element] };
  }

  private renderForm(sel: Resolved): void {
    const form = ensureEl("styleForm");
    if (String(sel.path) !== String(this.current?.path)) form.scrollTop = 0;
    this.current = sel;
    this.layer = this.layerOf(sel);
    this.detach(); // the rows below are about to be replaced
    form.replaceChildren();
    destroyControlDialogs();
    if (sel.element !== "frame") this.framesDialog.close();
    if (sel.element !== "compass") this.compassesDialog.close();
    if (!sel.value) return;

    if (sel.layer && !Layers.isOn(sel.layer)) form.append(this.banner(sel.layer));

    const render = (target: Resolved, rootTitle: string) =>
      SchemaForm.render(target.schema, target.value!, {
        meta: styleMeta,
        controls: CUSTOM_CONTROLS,
        rootTitle,
        onChange: (relative, value) => this.change(relative, value, target)
      });
    const title = layerLabel(sel.element);
    if (this.layer) this.layerBox.append(render(this.layer, title));
    this.nodeBox.append(render(sel, sel.group ? `${title}: ${sel.group}` : title));
    form.append(this.layerBox, this.nodeBox);
    this.addExtraRows(this.nodeBox, sel);

    if (this.layer) this.layerDecoration.attach(this.layer);
    this.decoration.attach(sel);
  }

  private detach(): void {
    for (const decoration of [this.layerDecoration, this.decoration]) decoration.detach();
    this.layerBox.replaceChildren();
    this.nodeBox.replaceChildren();
  }

  private setBaseline(baseline: Baseline | undefined): void {
    for (const decoration of [this.layerDecoration, this.decoration]) decoration.setBaseline(baseline);
  }

  /** Set one value on the store and run its effect; `relative` is a path below the selection's node.
   * `sel` is the selection the form was rendered for, so a control whose dialog outlives a re-render
   * still writes to the element it belongs to */
  private change(relative: string[], value: unknown, sel: Resolved | undefined = this.current): void {
    if (!sel) return;
    // only a value the schema declares and accepts reaches the store, whoever wrote it and whenever
    const field = SchemaForm.fieldAt(sel.schema, relative);
    if (!field || (value !== undefined && !field.safeParse(value).success)) return;
    const path = [...sel.path, ...relative];
    const node = getPath(styles, path.slice(0, -1)) as Record<string, unknown> | undefined;
    if (!node) return;
    const key = path.at(-1)!;
    if (value === undefined) delete node[key];
    else node[key] = value;
    runEffect(sel, path);
    if (sel.element === "grid") updateGridSizeReadout();
    // a control whose dialog wrote the store fires no form event, so the previews follow the store
    (sel === this.layer ? this.layerDecoration : this.decoration).refreshPreview();
  }

  private banner(layer: LayerId): HTMLElement {
    const banner = document.createElement("div");
    banner.className = "banner";
    banner.append(`${t("{{- layer}} layer is hidden.", { layer: layerLabel(layer) })} `);
    const link = document.createElement("a");
    link.textContent = t("Turn on");
    link.addEventListener("click", () => {
      Layers.show(layer);
      if (this.current) this.renderForm(this.current);
    });
    banner.append(link);
    return banner;
  }

  /** The body of the card SchemaForm titles by the selection, where the element's own rows live */
  private rootBody(form: HTMLElement): Element {
    return form.querySelector('.schema-form > details[data-section=""] > .body') ?? form.querySelector(".schema-form")!;
  }

  /** A row outside the schema */
  private extraRow(label: string, tip: string, ...controls: HTMLElement[]): HTMLElement {
    const extra = row(label, ...controls);
    extra.dataset.tip = tip;
    return extra;
  }

  // the rows that are not fields: readouts, preset pickers and the one app option users look for here
  private addExtraRows(form: HTMLElement, sel: Resolved): void {
    if (sel.element === "grid") {
      const output = document.createElement("output");
      output.id = "styleGridSizeFriendly";
      const link = document.createElement("a");
      link.href = "https://github.com/Azgaar/Fantasy-Map-Generator/wiki/Scale-and-distance#grids";
      link.target = "_blank";
      link.innerHTML = `<span data-tip="${t("Open wiki article scale and distance to know about grid scale")}" class="icon-info-circled pointer"></span>`;
      const extra = this.extraRow(t("Cell size"), t("Distance between grid cell centers (in map scale)"), output, link);
      form.querySelector('[data-field="options.scale"]')?.after(extra);
      updateGridSizeReadout();
    }

    // not a field: assigns a ready-made look into the vignette and asks the editor to re-render
    if (sel.element === "vignette") {
      const select = document.createElement("select");
      select.append(
        new Option(t("Select a preset…"), ""),
        ...Object.keys(VIGNETTE_PRESETS).map(name => new Option(VIGNETTE_PRESET_LABELS[name] ?? name, name))
      );
      select.addEventListener("change", () => {
        const preset = VIGNETTE_PRESETS[select.value];
        if (!preset) return;
        Object.assign(styles.vignette.attrs, preset.attrs);
        Object.assign(styles.vignette.options, preset.options);
        applyVignetteOptions();
        this.redraw(sel);
      });
      this.addPresetRow(form, t("Select a precreated vignette"), select);
    }

    if (sel.element === "frame") {
      this.addLooksRow(form, this.framesDialog, t("Generate a random frame"), () => this.setFrame(getRandomFrame()));
      const title = form.querySelector<HTMLInputElement>('[data-field="groups.title.options.text"] input');
      if (title) title.placeholder = options.map.lore.name;
    }

    if (sel.element === "compass") {
      this.addLooksRow(form, this.compassesDialog, t("Generate a random compass"), () => this.setRose(getRandomRose()));
    }

    if (sel.element === "emblems") {
      const spec: FieldSpec = {
        path: [],
        kind: "checkbox",
        label: "",
        nullable: false,
        optional: false,
        valueType: "boolean"
      };
      const checkbox = STANDARD_CONTROLS.checkbox(spec, options.app.emblems.showAll, checked => {
        Options.set(options => {
          options.app.emblems.showAll = Boolean(checked);
        });
        Camera.settle();
      });
      const extra = this.extraRow(
        t("Show all"),
        t("Show emblem groups even if their size is too small or too big at the current scale"),
        checkbox
      );
      extra.dataset.field = "showAll";
      this.rootBody(form).append(extra);
    }

    if (["temperature", "precipitation", "winds", "currents"].includes(sel.element)) {
      const { month, day } = options.map.lore.calendar;
      const select = document.createElement("select");
      select.append(
        new Option(t("Year"), "annual"),
        new Option(`${t("Current date")}: ${day} ${Dates.monthName(month)}`, "date"),
        ...range(1, 13).map(month => new Option(Dates.monthName(month), String(month)))
      );
      select.value = String(options.app.climate.mode);
      select.addEventListener("change", () => {
        Options.set(options => {
          options.app.climate.mode =
            select.value === "annual" || select.value === "date" ? select.value : +select.value;
        });
        ClimateDisplay.preview = null;
        Layers.draw("temperature", "precipitation", "winds", "currents");
        if (Dialog.isOpen("climateEditor")) void Controllers.ClimateEditor.refresh();
      });
      const extra = this.extraRow(
        t("Month"),
        t("Temperature, Precipitation, Winds and Currents show the same month; the map's date is kept"),
        select
      );
      extra.dataset.field = "month";
      this.rootBody(form).prepend(extra);
    }
  }

  /** The row of the ready-made looks, on top of the element's own */
  private addPresetRow(form: HTMLElement, tip: string, ...controls: HTMLElement[]): void {
    const extra = this.extraRow(t("Preset"), tip, ...controls);
    extra.dataset.field = "preset";
    this.rootBody(form).prepend(extra);
  }

  /** A gallery of ready-made looks and a button that makes a random one */
  private addLooksRow(form: HTMLElement, looks: { open(): void }, shuffleTip: string, onShuffle: () => void): void {
    const gallery = pickButton();
    gallery.textContent = t("Select a preset…");
    gallery.addEventListener("click", () => looks.open());
    const shuffle = htmlEl("button", { type: "button", className: "icon-shuffle sideButton" });
    shuffle.dataset.tip = shuffleTip;
    shuffle.addEventListener("click", onShuffle);
    this.addPresetRow(form, t("Select a preset…"), gallery, shuffle);
  }

  private setFrame(preset: FrameStyle): void {
    deepMerge(styles.frame, getFrameStyle(preset));
    this.redraw({ element: "frame", layer: "frame" });
  }

  private setRose(rose: CompassRose): void {
    Object.assign(styles.compass.groups.compassRose.options, rose);
    this.redraw({ element: "compass", layer: "compass" });
  }

  /** Show an element whose style was replaced as a whole */
  private redraw({ element, layer }: Pick<Resolved, "element" | "layer">): void {
    StyleWriter.write(element);
    if (layer) Layers.draw(layer);
    this.render();
  }

  private glow(withGroup: boolean): void {
    this.elementSelect.classList.add("glow");
    this.groupSelect.classList.toggle("glow", withGroup);
    window.clearTimeout(this.glowTimer);
    this.glowTimer = window.setTimeout(() => {
      this.elementSelect.classList.remove("glow");
      this.groupSelect.classList.remove("glow");
    }, 1500);
  }
}

/** What the editor resolves a selection to: the store node, its schema subtree and the path to it */
type Resolved = StyleSelection & {
  path: string[];
  schema: z.ZodObject;
  value: object | undefined;
  entries?: GroupEntry[]; // the group list of a grouped element
};

class FormDecoration {
  private readonly folded = new Map<string, boolean>(); // section open state per element, for the session
  private cards: HTMLDetailsElement[] = [];
  private selection?: Resolved;
  private baseline?: Baseline;
  private sample = "Sample"; // the words a font sample shows, read once per render from the map
  private neutral = NEUTRAL;

  /** `reset` writes a preset value and re-renders the form */
  constructor(
    private readonly form: HTMLElement,
    private readonly reset: (relative: string[], value: unknown) => void
  ) {
    // the control has written the store by the time the event bubbles here; a tick later is safe for every widget
    const onEdit = (event: Event) => {
      const field = (event.target as Element | null)?.closest<HTMLElement>("[data-field]");
      if (!field || !form.contains(field)) return;
      window.setTimeout(() => this.mark(field), 0);
    };
    form.addEventListener("input", onEdit);
    form.addEventListener("change", onEdit);
  }

  /** Look at the form as freshly rendered for `sel`: restore the folded cards and draw the preset marks */
  attach(sel: Resolved): void {
    this.selection = sel;
    this.sample = fontSample().split(",")[0]; // one name is enough for the header
    this.neutral = sampleColor();
    this.cards = Array.from(this.form.querySelectorAll<HTMLDetailsElement>("details[data-section]"));
    for (const card of this.cards) {
      const key = `${sel.element}/${card.dataset.section}`;
      if (this.folded.has(key)) card.open = this.folded.get(key)!;
      card.addEventListener("toggle", () => this.folded.set(key, card.open));
    }
    for (const field of this.fields) this.addResetButton(field);
    this.markAll();
  }

  /** The form is gone; drop what pointed at it */
  detach(): void {
    this.cards = [];
    this.selection = undefined;
  }

  /** The tab renders before the preset is loaded; once it is, the marks appear */
  setBaseline(baseline: Baseline | undefined): void {
    this.baseline = baseline;
    this.markAll();
  }

  /** A value reached the store; the previews follow once a gate has switched its body and marked itself */
  refreshPreview(): void {
    window.setTimeout(() => this.updatePreviews(), 0);
  }

  private get fields(): HTMLElement[] {
    return Array.from(this.form.querySelectorAll<HTMLElement>("[data-field]"));
  }

  private relativeOf(field: HTMLElement): string[] {
    return field.dataset.field!.split(".");
  }

  /** the store path of a form field: the selection's node plus the field's own path */
  private pathOf(field: HTMLElement): string[] {
    return [...this.selection!.path, ...this.relativeOf(field)];
  }

  private addResetButton(field: HTMLElement): void {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "reset icon-ccw";
    button.addEventListener("click", event => {
      event.stopPropagation();
      const diff = this.baseline?.diffAt(this.pathOf(field));
      if (diff) this.reset(this.relativeOf(field), diff.presetValue);
    });
    // a composite field's rows: the button sits on the first, the others get a blank of the same width
    // so all the rows' controls line up; a row part or a gate takes it itself
    const slots = Array.from(field.querySelectorAll<HTMLElement>(":scope > .ctl, :scope > .row > .ctl"));
    if (!slots.length) {
      field.append(button);
      return;
    }
    slots[0].append(button);
    for (const slot of slots.slice(1)) {
      const blank = button.cloneNode() as HTMLElement;
      blank.classList.add("blank");
      slot.append(blank);
    }
  }

  private markAll(): void {
    for (const field of this.fields) this.mark(field);
    this.updatePreviews();
  }

  // a changed field shows its reset button; the button's tip names the value it restores
  private mark(field: HTMLElement): void {
    if (!this.selection) return;
    const diff = this.baseline?.diffAt(this.pathOf(field));
    field.classList.toggle("changed", diff?.changed ?? false);
    const button = field.querySelector<HTMLElement>(".reset");
    if (!button || !diff) return;
    const value = diff.presetValue;
    const text = value == null ? "unset" : typeof value === "object" ? JSON.stringify(value) : String(value);
    button.dataset.tip = t("Reset to preset value: {{value}}", { value: text });
  }

  private updatePreviews(): void {
    if (!this.selection) return;
    for (const card of this.cards) {
      card.querySelector<HTMLElement>("summary > .preview")!.replaceChildren(...this.preview(card));
    }
  }

  // what the card's own rows (not a nested card's) produce, read from the store as the two bags a
  // node carries; the card's gate is off when its body is hidden
  private preview(card: HTMLDetailsElement): Element[] {
    const values: PreviewValues = { attrs: {}, options: {} };
    for (const field of this.fields) {
      if (field.closest("details[data-section]") !== card) continue;
      const relative = this.relativeOf(field);
      const bag = relative.includes("options") ? values.options : values.attrs;
      bag[relative.at(-1)!] = getPath(styles, this.pathOf(field));
    }
    const off = card.querySelector<HTMLElement>(":scope > .body")?.hidden ?? false;
    return cardPreview(values, { sample: this.sample, off, neutral: this.neutral });
  }
}

export const StyleEditor = new StyleEditorController();
