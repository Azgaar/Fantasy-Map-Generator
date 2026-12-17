import { Controllers } from "@/controllers";
import { effectAt } from "@/controllers/style/effects";
import { Routes } from "@/model/economy/routes-generator";
import { Pack } from "@/model/graph/pack-generator";
import { MapEntities } from "@/model/map-entities";
import { Options } from "@/model/options/options-model";
import { Climate } from "@/model/physical/climate/climate";
import { updateClimate } from "@/model/physical/climate/update-climate";
import { Ice } from "@/model/physical/ice-generator";
import { NameBases } from "@/model/society/names/name-bases";
import { Events } from "@/model/story/events";
import { HeightmapColorSchemes } from "@/renderers/heightmap/heightmap-color-schemes";
import { type LayerId, Layers } from "@/renderers/layers";
import { StyleWriter } from "@/renderers/style-writer";
import type { ChangeRow, Proposal } from "@/services/assistant/chats";
import { Dialog } from "@/ui/dialog/dialog";
import { refreshEditors } from "@/ui/dialog/dialog-helpers";
import { invokeActiveZooming } from "@/ui/map/zoom";
import { findEl } from "@/utils/node-utils";
import { getPath } from "@/utils/object-utils";
import { errorText } from "@/utils/string-utils";
import { Change, isSame, type Side } from "./change";
import { OPERATIONS, runOperation } from "./operations";
import { StylePresets } from "./style-presets";
import { World } from "./world";

const isClimate = (op?: string) => Boolean(op?.startsWith("Climate."));

type Batch = Proposal["operations"];
export type Action = "apply" | "undo" | "redo";

/** What each action needs and does: a proposal in state `from`, on a map that still shows the `expects` side of the
 * change, gets the `writes` side written and moves to state `to` */
const ACTIONS: Record<Action, { from: Proposal["state"]; expects: Side; writes: Side; to: Proposal["state"] }> = {
  apply: { from: "proposed", expects: "before", writes: "after", to: "applied" },
  undo: { from: "applied", expects: "after", writes: "before", to: "undone" },
  redo: { from: "undone", expects: "before", writes: "after", to: "applied" }
};

/** A proposal is a batch of operations the Assistant wants to run, shown to the user as a card before anything
 * changes: Preview → Apply → Undo → Redo, or Discard. See docs/prd/assistant.md */
class ProposalLifecycle {
  /** Load what operations read from files, such as a style preset or a name base; call before `propose` */
  async prepare(operations: unknown): Promise<void> {
    const named = NameBases.all.map(({ id }) => id).filter(id => JSON.stringify(operations)?.includes(`"${id}"`));
    await Promise.all([StylePresets.preload(operations), NameBases.load(named)]);
  }

  /** Try the operations on a draft of the map and record what they change. The live map is never touched, and one
   * failing operation fails the whole batch. Returns the proposal, or the reason there is none */
  propose(summary: string, operations: unknown, number: number, mapId: number): Proposal | string {
    const batch = this.parse(operations);
    if (typeof batch === "string") return batch;
    const live = World.live();
    const draft = live.draft();
    let rows: Omit<ChangeRow, "entity">[];
    let draftNames: Map<string, string>; // an added entity has its name only in the draft, a removed one only live
    try {
      [rows, draftNames] = draft.asLive(() => {
        const results: unknown[] = [];
        batch.forEach(({ op, args }, index) => {
          results.push(runOperation(op, this.resolve(args, results) as unknown[]));
          // the map follows its climate at once, so the operations after work on what came of it
          const settled = !isClimate(batch[index + 1]?.op);
          if (isClimate(op) && settled && !isSame(options.map.climate, live.climate)) updateClimate();
        });
        const rows = Change.record(live, draft);
        return [rows, new Map(rows.map(({ key }) => [key, this.name(key)]))] as const;
      });
    } catch (error) {
      return errorText(error);
    }
    if (!rows.length) return "These operations change nothing";
    const regenerating = rows.find(
      row => row.key === Change.STYLE && effectAt(row.field.split(".")) === "regenerateRelief"
    );
    if (regenerating)
      return `${regenerating.field} regenerates every relief icon, which Undo cannot restore: the user changes it in the Style tab`;
    const change = rows.map(row => ({ ...row, entity: this.label(row.key, draftNames.get(row.key)!) }));
    return { number, mapId, summary, operations: batch, change, state: "proposed" };
  }

  /** The quick check behind the card's button: the right state, the right map, and nobody changed the same values */
  ready(action: Action, proposal: Proposal, mapId: number): boolean {
    const { from, expects } = ACTIONS[action];
    if (proposal.state !== from || proposal.mapId !== mapId) return false;
    return new Change(proposal.change).matches(World.live(), expects);
  }

  /** The full check before running: ready, and the result breaks no reference between entities */
  can(action: Action, proposal: Proposal, mapId: number): boolean {
    if (!this.ready(action, proposal, mapId)) return false;
    return new Change(proposal.change).keepsReferencesIntact(World.live(), ACTIONS[action].writes);
  }

  /** Apply, undo or redo the proposal on the live map and redraw what it touched; false when it cannot */
  run(action: Action, proposal: Proposal, mapId: number): boolean {
    if (!this.can(action, proposal, mapId)) return false;
    const change = new Change(proposal.change);
    change.writeTo(World.live(), ACTIONS[action].writes);
    proposal.state = ACTIONS[action].to;
    this.refresh(change);
    return true;
  }

  discard(proposal: Proposal): void {
    if (proposal.state === "proposed") proposal.state = "discarded";
  }

  private parse(operations: unknown): Batch | string {
    if (!Array.isArray(operations) || !operations.length) return "Propose at least one operation";
    const batch: Batch = [];
    for (const item of operations) {
      const { op, args = [] } = (item ?? {}) as { op?: unknown; args?: unknown };
      if (typeof op !== "string" || !OPERATIONS.has(op))
        return `Unknown operation ${JSON.stringify(op)}. Registered operations: ${[...OPERATIONS].join(", ")}`;
      if (!Array.isArray(args)) return `The args of ${op} must be a list, in the order of its parameters`;
      batch.push({ op, args });
    }
    return batch;
  }

  /** `{ result: n }` in args stands for what operation n (0-based) of the same batch returned, such as a new id;
   * `{ result: n, type: "burg" }` stands for its key, such as "burg:12" */
  private resolve(arg: unknown, results: unknown[]): unknown {
    if (Array.isArray(arg)) return arg.map(item => this.resolve(item, results));
    if (typeof arg !== "object" || arg === null || !Number.isInteger((arg as { result?: unknown }).result)) return arg;
    const { result: n, type, ...rest } = arg as { result: number; type?: unknown };
    if (Object.keys(rest).length || (type !== undefined && typeof type !== "string")) return arg;
    if (n < 0 || n >= results.length)
      throw new Error(`{ result: ${n} } must name an earlier operation of the batch, counted from 0`);
    if (results[n] === undefined) throw new Error(`Operation ${n} returns nothing to refer to`);
    return type === undefined ? results[n] : `${type}:${results[n]}`;
  }

  /** An entity's name on the map entered now; cells and lore have none */
  private name(key: string): string {
    const ref = MapEntities.parseKey(key);
    return ref ? MapEntities.getName(ref) : "";
  }

  /** A row's entity as the card names it */
  private label(key: string, fallback: string): string {
    if (key === Change.LORE) return "Map lore";
    if (key === Change.STYLE) return "Style";
    if (key === Change.MATRIX) return "Biomes matrix";
    if (key === Change.CLIMATE) return "Climate";
    if (key === Change.DEALS) return "Trade deals";
    const ref = MapEntities.parseKey(key);
    if (!ref) return "Cells";
    const { kind } = MapEntities.getDisplay(ref);
    const name = this.name(key) || fallback;
    return name ? `${kind}: ${name}` : kind;
  }

  private refresh(change: Change): void {
    void NameBases.loadUsed(); // a culture may have taken another base
    Events.reload(); // events are written as rows, past its index
    if (change.keys.has(Change.CLIMATE)) {
      Climate.forget();
      Ice.generate();
      Routes.sync(); // its river edges follow the rivers
      Layers.draw("ice");
    }
    Layers.draw(...change.layers);
    this.refreshStyle(change.stylePaths);
    Pack.markChanged(); // the draft's edits forgot only the draft's numbers
    Options.save();
    refreshEditors();
    for (const key of change.keys) this.refreshNameInputs(key);
    if (change.renamed.has(findEl("nameEditor")?.dataset.entity ?? "")) Dialog.close("nameEditor"); // it holds the old name
    if (findEl("notesEditor")) void Controllers.NotesEditor.refresh();
    if (change.keys.has(Change.LORE) && findEl("loreEditor")) void Controllers.LoreEditor.refresh();
    if (change.keys.has(Change.CLIMATE) && findEl("climateEditor")) void Controllers.ClimateEditor.refresh();
  }

  /** Run what each changed style value declares (see style-editor/effects), drawing each layer once */
  private refreshStyle(paths: string[][]): void {
    if (!paths.length) return;
    const layers = new Set<LayerId>();
    let zoom = false;
    for (const path of paths) {
      const effect = effectAt(path);
      if (path.includes("attrs")) StyleWriter.writeAttr(path);
      if (path.at(-1) === "scheme") HeightmapColorSchemes.ensure(getPath(styles, path) as string); // a custom gradient
      if (effect === "zoom") zoom = true;
      if (effect === "draw" && Layers.has(path[0])) layers.add(path[0]);
    }
    Layers.draw(...layers);
    if (zoom) invokeActiveZooming();
    if (findEl("styleForm")?.childElementCount) void Controllers.StyleEditor.refresh();
  }

  /** Entity editors show the name in an input; update it only when that editor shows this entity */
  private refreshNameInputs(key: string): void {
    const ref = MapEntities.parseKey(key);
    const entity = ref && (MapEntities.get(ref) as { name?: string; fullName?: string } | undefined);
    if (!ref || !entity) return;
    const value = entity.name ?? "";
    if (ref.type === "state") return; // refreshEditors showed the State Editor anew
    if (ref.type === "province") {
      const full = findEl<HTMLInputElement>("provinceFormEditorFull");
      if (full && findEl("provinceFormEditor")?.dataset.province === String(ref.id))
        full.value = entity.fullName ?? value;
    } else {
      const dialog = findEl(`${ref.type}Editor`);
      const shown = findEl(`${ref.type}Name`); // an input where the name is typed in place, text elsewhere
      if (dialog?.dataset.entity !== key || !shown) return;
      if (shown instanceof HTMLInputElement) shown.value = value;
      else shown.textContent = value;
      if (ref.type === "burg") void Controllers.BurgEditor.refreshName();
    }
  }
}

export const Proposals = new ProposalLifecycle();
