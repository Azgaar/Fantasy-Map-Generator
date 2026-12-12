import { type D3DragEvent, drag, easeSinInOut, select, transition } from "d3";
import { Controllers } from "@/controllers";
import { Pack } from "@/model/graph/pack-generator";
import { Icons } from "@/model/icons";
import { BattleSite } from "@/model/political/battle/battle-site";
import type { Regiment } from "@/model/political/military-generator";
import { Military } from "@/model/political/military-generator";
import { Tags } from "@/model/tags";
import {
  drawRegiment,
  getRegimentStep,
  getRegimentWidth,
  moveRegiment,
  regimentContent,
  regimentTransform,
  updateRegimentIcon
} from "@/renderers/draw-military";
import { Layers } from "@/renderers/layers";
import { speak } from "@/services/speech";
import { Dialog } from "@/ui/dialog/dialog";
import { noteButton, refreshEditors, speakButton } from "@/ui/dialog/dialog-helpers";
import { applyDefaultViewboxEvents } from "@/ui/map/viewbox-events";
import { StatusLine } from "@/ui/status-line";
import { toast } from "@/ui/toasts";
import { sentences, t } from "@/utils/i18n";
import { ensureEl, findEl, getPointer } from "@/utils/node-utils";
import { rn, si } from "@/utils/number-utils";
import { capitalize } from "@/utils/string-utils";

let selectedRegiment: SVGGElement | null = null;

function editRegiment(selector: string): void {
  if (options.app.mode) return;
  Dialog.closeAll(".stable");
  Layers.show("military");

  bindRegiments();
  selectedRegiment = document.querySelector<SVGGElement>(selector);
  if (!selectedRegiment) return;
  if (!pack.states[+selectedRegiment.dataset.state!]) return;
  const regiment = getRegiment();
  if (!regiment) return;

  renderDialog();
  updateRegimentData(regiment);
  drawBase();
  drawRotationControl();

  Dialog.open("regimentEditor", {
    title: t("Edit Regiment"),
    onClose: closeEditor,
    position: { my: "left top", at: "left+10 top+10", of: "#map" }
  });
}

function bindRegiments(): void {
  const armies = select(Layers.get("military").find());
  armies.selectAll(":scope > g").classed("draggable", true);
  armies.selectAll<SVGGElement, unknown>(":scope > g > g").call(
    drag<SVGGElement, unknown>()
      .subject(function () {
        const reg = regimentOf(this);
        return { x: reg?.x ?? 0, y: reg?.y ?? 0 }; // the regiment keeps its offset from the pointer
      })
      .on("drag", dragRegiment)
  );
}

function renderDialog(): void {
  Dialog.destroy("regimentEditor");
  const editorHtml = /* html */ `<div id="regimentEditor" class="dialog">
    <style>
      #regimentEditor div.label {
        display: inline-block;
        width: 5.5em;
        padding: 0.3em 0;
      }

      #regimentEditor input[type="number"] {
        width: 5em;
      }
    </style>
    <div id="regimentBody" style="padding-bottom: 0.3em">
      <div style="padding-bottom: 0.2em">
        <button id="regimentType" data-tip="${sentences(t("Regiment type (land or naval)"), t("Click to change"))}"></button>
        <input
          id="regimentName"
          data-tip="${t("Type to rename")}"
          autocorrect="off"
          spellcheck="false"
          style="width: 13em"
        />
        ${speakButton("regimentNameSpeak")}
        <i id="regimentNameRestore" data-tip="${t("Reset to default")}" class="icon-ccw pointer"></i>
      </div>
      <div data-tip="${t("Regiment icon")}" style="display: flex; align-items: center">
        <div class="label">${t("Icon")}:</div>
        <div id="regimentIcon" translate="no" style="font-size: 1.5em; width: 3.7em; display: flex"></div>
        <button id="regimentIconChange" style="padding: 0; width: 4.5em">${t("Change")}</button>
      </div>
      <div data-tip="${t("Regiment tags (comma-separated)")}">
        <div class="label">${t("Tags")}:</div>
        <input
          id="regimentTags"
          placeholder="${t("Tags")}"
          autocorrect="off"
          spellcheck="false"
          style="width: 13em"
        />
      </div>
      <div id="regimentComposition" class="table"></div>
    </div>
    <div id="regimentBottom">
      <button id="regimentAttack" data-tip="${t("Attack foreign regiment")}" class="icon-button-melee"></button>
      <button id="regimentAdd" data-tip="${t("Create a new regiment or fleet")}" class="icon-user-plus"></button>
      <button id="regimentSplit" data-tip="${t("Split regiment into 2 separate ones")}" class="icon-half"></button>
      <button
        id="regimentAttach"
        data-tip="${t("Attach regiment to another one (include this regiment to another one)")}"
        class="icon-attach"
      ></button>
      <button id="regimentToggleVisibility" data-tip="${t("Toggle regiment visibility on the map")}" class="icon-eye"></button>
      <button id="regimentRegenerateLegend" data-tip="${t("Regenerate legend for this regiment")}" class="icon-retweet"></button>
      ${noteButton("regimentLegend", t("Edit free text notes (legend)"))}
      <button
        id="regimentRemove"
        data-tip="${t("Remove")}"
        data-shortcut="Delete"
        class="icon-trash fastDelete"
      ></button>
    </div>
  </div>`;

  ensureEl("dialogs").insertAdjacentHTML("beforeend", editorHtml);

  ensureEl("regimentNameRestore").addEventListener("click", restoreName);
  ensureEl("regimentNameSpeak").addEventListener("click", () =>
    speak(ensureEl<HTMLInputElement>("regimentName").value)
  );
  ensureEl("regimentType").addEventListener("click", changeType);
  ensureEl("regimentName").addEventListener("change", changeName);
  ensureEl("regimentIconChange").addEventListener("click", changeIcon);
  ensureEl("regimentTags").addEventListener("change", changeTags);
  ensureEl("regimentAttack").addEventListener("click", toggleAttack);
  ensureEl("regimentToggleVisibility").addEventListener("click", toggleVisibility);
  ensureEl("regimentRegenerateLegend").addEventListener("click", regenerateLegend);
  ensureEl("regimentLegend").addEventListener("click", editLegend);
  ensureEl("regimentSplit").addEventListener("click", splitRegiment);
  ensureEl("regimentAdd").addEventListener("click", toggleAdd);
  ensureEl("regimentAttach").addEventListener("click", toggleAttach);
  ensureEl("regimentRemove").addEventListener("click", removeRegiment);
}

function getRegiment(): Regiment | undefined {
  if (!selectedRegiment) return undefined;
  return pack.states[+selectedRegiment.dataset.state!]?.military?.find(r => r.i === +selectedRegiment!.dataset.id!);
}

function updateRegimentData(regiment: Regiment): void {
  ensureEl("regimentType").className = regiment.n ? "icon-anchor" : "icon-users";
  ensureEl<HTMLInputElement>("regimentName").value = regiment.name;
  ensureEl("regimentIcon").innerHTML = Icons.html(regiment.icon ?? "");
  ensureEl<HTMLInputElement>("regimentTags").value = Tags.format(regiment.tags);
  ensureEl("regimentToggleVisibility").className = regiment.hidden ? "icon-eye-off" : "icon-eye";

  const composition = ensureEl("regimentComposition");
  composition.innerHTML = options.map.military.units
    .map(u => {
      return `<div data-tip="${t("{{unit}} number. Input to change", { unit: capitalize(u.name) })}">
        <div class="label">${capitalize(u.name)}:</div>
        <input data-u="${u.name}" type="number" min=0 step=1 value="${Military.getTroops(regiment.u[u.name])}">
        <i>${u.type}</i></div>`;
    })
    .join("");

  composition.insertAdjacentHTML(
    "beforeend",
    `<div data-tip="${t("Military power as the forces fight: units number multiplied by unit power and by upkeep")}">
      <div class="label">${t("Power")}:</div>
      <span id="regimentPower"></span></div>`
  );
  composition.querySelectorAll("input").forEach(el => {
    el.addEventListener("change", changeUnit);
  });
  updateRegimentPower(regiment);
}

function updateRegimentPower(regiment: Regiment): void {
  const upkeep = rn(Military.getUpkeep(regiment.state) * 100);
  ensureEl("regimentPower").textContent =
    `${si(Military.getTroops(Military.getRegimentPower(regiment)))} (${upkeep}% ${t("upkeep")})`;
}

function toggleVisibility(): void {
  const reg = getRegiment();
  if (!reg) return;
  reg.hidden = !reg.hidden;
  ensureEl("regimentToggleVisibility").className = reg.hidden ? "icon-eye-off" : "icon-eye";
  Layers.draw("military");
  bindRegiments(); // the redraw replaced the regiment nodes
  selectedRegiment = findEl<SVGGElement>(selectedRegiment!.id) ?? selectedRegiment; // a hidden one is not drawn
  drawRotationControl();
  refreshEditors();
}

function drawBase(): void {
  const reg = getRegiment();
  if (!reg || !selectedRegiment) return;
  const clr = pack.states[+selectedRegiment.dataset.state!].color;
  const base = select<SVGGElement, unknown>("#viewbox")
    .insert("g", () => Layers.get("military").getEl())
    .attr("id", "regimentBase")
    .attr("stroke", "#000")
    .attr("cursor", "move")
    .html(
      // the base and the rotation control keep their screen size; both go with the base
      /* html */ `<style>
    #regimentBase {
      stroke-width: var(--px);
    }

    #regimentBase circle {
      r: calc(5 * var(--px));
    }

    #regimentBase .regimentDragLine {
      marker-end: url(#end-arrow);
      stroke: #333333;
      stroke-dasharray: calc(5 * var(--px));
      stroke-dashoffset: calc(1000 * var(--px));
      animation: regimentDragDash 80s linear backwards;
    }

    #rotationControl {
      r: calc(4 * var(--px));
      stroke-width: var(--px);
      pointer-events: all;
    }

    @keyframes regimentDragDash {
      to {
        stroke-dashoffset: 0;
      }
    }
    </style>`
    )
    .attr("data-tip", t("Regiment base. Drag to re-base the regiment"));

  base
    .append("line")
    .attr("x1", reg.bx)
    .attr("y1", reg.by)
    .attr("x2", reg.x)
    .attr("y2", reg.y)
    .attr("class", "regimentDragLine");
  base
    .append("circle")
    .attr("cx", reg.bx)
    .attr("cy", reg.by)
    .attr("fill", clr ?? null)
    .call(drag<SVGCircleElement, unknown>().on("drag", dragBase));
}

/** a handle on the box edge, inside the regiment: it moves, turns and zooms with it */
function drawRotationControl(): void {
  const reg = getRegiment();
  if (!reg || !selectedRegiment) return;

  select("#rotationControl").remove();
  select(selectedRegiment)
    .append("circle")
    .attr("id", "rotationControl")
    .attr("cx", `${getRegimentWidth(reg) / 200}em`) // the box edge in the layer font, 100 at scale 1
    .attr("fill", "yellow")
    .attr("stroke", "black")
    .attr("cursor", "alias")
    .attr("data-tip", t("Drag to rotate the regiment"))
    .call(
      drag<SVGCircleElement, unknown>()
        .container(() => Layers.get("military").getEl()) // map units, not the turned regiment's own
        .subject(event => ({ x: event.x, y: event.y }))
        .on("drag", rotateRegiment)
    );
}

function rotateRegiment(event: D3DragEvent<SVGCircleElement, unknown, unknown>): void {
  const reg = getRegiment();
  if (!reg || !selectedRegiment) return;
  const angle = rn(Math.atan2(event.y - reg.y, event.x - reg.x) * (180 / Math.PI), 2);
  Military.rotate(reg.state, reg.i, angle);
  selectedRegiment.setAttribute("transform", regimentTransform(reg));
}

function updateRegimentElement(reg: Regiment, el: SVGGElement): void {
  el.innerHTML = regimentContent(reg);
  if (el === selectedRegiment) drawRotationControl();
}

function changeType(): void {
  const reg = getRegiment();
  if (!reg || !selectedRegiment) return;
  Military.setNaval(reg.state, reg.i, !reg.n);
  ensureEl("regimentType").className = reg.n ? "icon-anchor" : "icon-users";
  updateRegimentElement(reg, selectedRegiment);
}

function changeName(this: HTMLInputElement): void {
  const reg = getRegiment();
  if (!reg || !selectedRegiment) return;
  if (!this.value.trim()) return;
  Military.rename(reg.state, reg.i, this.value);
  selectedRegiment.dataset.name = reg.name;
  updateRegimentElement(reg, selectedRegiment);
}

function changeTags(this: HTMLInputElement): void {
  const reg = getRegiment();
  if (!reg) return;
  Tags.set(reg, this.value);
  this.value = Tags.format(reg.tags);
}

function restoreName(): void {
  const reg = getRegiment();
  if (!reg || !selectedRegiment) return;
  const regs = pack.states[+selectedRegiment.dataset.state!].military!;
  Military.rename(reg.state, reg.i, Military.getName(reg, regs));
  selectedRegiment.dataset.name = ensureEl<HTMLInputElement>("regimentName").value = reg.name;
  updateRegimentElement(reg, selectedRegiment);
}

function changeIcon(): void {
  const regiment = getRegiment();
  if (!regiment || !selectedRegiment) return;

  Controllers.IconPicker.open({
    current: regiment.icon ?? "",
    live: true,
    onPick: icon => {
      if (icon) Military.setIcon(regiment.state, regiment.i, icon);
      else regiment.icon = icon; // cancelling restores a regiment that had no icon
      ensureEl("regimentIcon").innerHTML = Icons.html(icon);
      updateRegimentIcon(selectedRegiment!.querySelector<SVGUseElement>(".regimentIcon")!, regiment);
    }
  });
}

function changeUnit(this: HTMLInputElement): void {
  const u = this.dataset.u!;
  const reg = getRegiment();
  if (!reg || !selectedRegiment) return;
  const units = Object.fromEntries(Object.entries(reg.u).map(([name, value]) => [name, Military.getTroops(value)]));
  Military.setUnits(reg.state, reg.i, { ...units, [u]: Math.max(0, Math.round(+this.value || 0)) });
  updateRegimentElement(reg, selectedRegiment);
  updateRegimentPower(reg);

  refreshEditors();
}

function splitRegiment(): void {
  const reg = getRegiment();
  if (!reg || !selectedRegiment) return;
  const state = +selectedRegiment.dataset.state!;
  let newId: number;
  try {
    newId = Military.split(state, reg.i, getRegimentStep());
  } catch {
    toast(t("Not enough forces to split"), "error");
    return;
  }

  ensureEl("regimentComposition")
    .querySelectorAll<HTMLInputElement>("input")
    .forEach(el => {
      el.value = String(Military.getTroops(reg.u[el.dataset.u!]));
    });
  updateRegimentElement(reg, selectedRegiment);
  updateRegimentPower(reg);
  drawRegiment(pack.states[state].military!.find(r => r.i === newId)!, state); // draw new reg below

  refreshEditors();
}

function toggleAdd(): void {
  const button = ensureEl("regimentAdd");
  button.classList.toggle("pressed");
  if (button.classList.contains("pressed")) {
    select<SVGGElement, unknown>("#viewbox").style("cursor", "crosshair").on("click", addRegimentOnClick);
    StatusLine.pin("regimentAdd", t("Click on map to create new regiment or fleet"));
  } else {
    StatusLine.unpin("regimentAdd");
    applyDefaultViewboxEvents();
  }
}

function addRegimentOnClick(this: SVGGElement, event: MouseEvent): void {
  if (!selectedRegiment) return;
  const [x, y] = getPointer(event, this);
  if (Pack.findCell(x, y) === undefined) return;
  const state = +selectedRegiment.dataset.state!;
  const i = Military.add(state, x, y);
  drawRegiment(pack.states[state].military!.find(r => r.i === i)!, state);

  refreshEditors();
  toggleAdd();
}

function toggleAttack(): void {
  const button = ensureEl("regimentAttack");
  button.classList.toggle("pressed");
  if (button.classList.contains("pressed")) {
    select<SVGGElement, unknown>("#viewbox").style("cursor", "crosshair").on("click", attackRegimentOnClick);
    StatusLine.pin("regimentAttack", t("Click on another regiment to initiate battle"));
    select(Layers.get("military").find()).selectAll(":scope > g").classed("draggable", false);
  } else {
    StatusLine.unpin("regimentAttack");
    select(Layers.get("military").find()).selectAll(":scope > g").classed("draggable", true);
    applyDefaultViewboxEvents();
  }
}

async function attackRegimentOnClick(this: SVGGElement, event: MouseEvent): Promise<void> {
  if (!selectedRegiment) return;
  const regSelected = (event.target as Element).closest<SVGGElement>("[data-layer=military] > g > g");
  if (!regSelected) {
    toast(t("Please click on a regiment to attack"), "error");
    return;
  }
  const oldState = +selectedRegiment.dataset.state!;
  const newState = +regSelected.dataset.state!;
  if ((regSelected as Node) === (selectedRegiment as Node)) {
    toast(t("Regiment cannot attack itself"), "error");
    return;
  }
  if (oldState === newState) {
    toast(t("Cannot attack fraternal regiment"), "error");
    return;
  }

  const attacker = getRegiment();
  const defender = pack.states[+regSelected.dataset.state!].military!.find(r => r.i === +regSelected.dataset.id!);
  if (!attacker || !defender || !attacker.a || !defender.a) {
    toast(t("Regiment has no troops to battle"), "error");
    return;
  }
  const atSea = (pack.cells.h[Pack.findCell(defender.x, defender.y) ?? -1] ?? 20) < 20; // by the coast too: no ground to fight on
  const reachesSea = Military.getUnitTypes(attacker).some(type => type === "naval" || type === "aviation");
  if (atSea && !attacker.n && !reachesSea) {
    toast(t("Land troops cannot reach a fleet on the open sea"), "error");
    return;
  }
  if (attacker.n && !defender.n && !BattleSite.getShore([defender.x, defender.y])) {
    toast(t("A fleet cannot reach troops away from the shore"), "error");
    return;
  }

  // save initial position to temp attribute
  attacker.px = attacker.x;
  attacker.py = attacker.y;
  defender.px = defender.x;
  defender.py = defender.y;

  // move attacker to defender
  moveRegiment(attacker, defender.x, rn(defender.y - getRegimentStep(), 2));

  // draw battle icon
  const attackTransition = transition().delay(300).duration(700).ease(easeSinInOut);
  select<SVGSVGElement, unknown>("#map")
    .append("text")
    .attr("text-rendering", "optimizeSpeed")
    .attr("x", window.innerWidth / 2)
    .attr("y", window.innerHeight / 2)
    .text("⚔️")
    .attr("font-size", 0)
    .attr("opacity", 1)
    .attr("dominant-baseline", "central")
    .attr("text-anchor", "middle")
    .transition(attackTransition)
    .attr("font-size", 1000)
    .attr("opacity", 0.2)
    .on("end", () => Controllers.BattleScreen.open(attacker, defender))
    .remove();

  StatusLine.unpin("regimentAttack");
  Dialog.close("regimentEditor");
}

function toggleAttach(): void {
  const button = ensureEl("regimentAttach");
  button.classList.toggle("pressed");
  if (button.classList.contains("pressed")) {
    select<SVGGElement, unknown>("#viewbox").style("cursor", "crosshair").on("click", attachRegimentOnClick);
    StatusLine.pin(
      "regimentMerge",
      t("Click on another regiment to unite both regiments. The current regiment will be removed")
    );
    select(Layers.get("military").find()).selectAll(":scope > g").classed("draggable", false);
  } else {
    StatusLine.unpin("regimentMerge");
    select(Layers.get("military").find()).selectAll(":scope > g").classed("draggable", true);
    applyDefaultViewboxEvents();
  }
}

function attachRegimentOnClick(this: SVGGElement, event: MouseEvent): void {
  if (!selectedRegiment) return;
  const regSelected = (event.target as Element).closest<SVGGElement>("[data-layer=military] > g > g");
  if (!regSelected) {
    toast(t("Please click on a regiment"), "error");
    return;
  }
  const newState = +regSelected.dataset.state!;
  if ((regSelected as Node) === (selectedRegiment as Node)) {
    toast(t("Cannot attach regiment to itself. Please click on another regiment"), "error");
    return;
  }

  const reg = getRegiment(); // reg to be attached
  if (!reg) return;
  const sel = pack.states[newState].military!.find(r => r.i === +regSelected.dataset.id!);
  if (!sel) return;

  Military.attach(+selectedRegiment.dataset.state!, reg.i, newState, sel.i);
  regSelected.querySelector("text.regimentTotal")!.textContent = String(Military.getTotal(sel));
  selectedRegiment.remove();

  refreshEditors();
  Dialog.close("regimentEditor");
  Controllers.RegimentEditor.open(`#${regSelected.id}`);
}

function regenerateLegend(): void {
  if (!selectedRegiment) return;
  const s = pack.states[+selectedRegiment.dataset.state!];
  const reg = getRegiment();
  if (reg) Military.generateNote(reg, s);
}

function editLegend(): void {
  const reg = getRegiment();
  if (!reg || !selectedRegiment) return;
  void Controllers.NotesEditor.open({ type: "regiment", id: reg.state, sub: reg.i });
}

function removeRegiment(): void {
  Dialog.confirm({
    title: t("Remove"),
    message: t("Are you sure you want to remove the regiment?"),
    confirm: t("Remove"),
    onConfirm: () => {
      if (!selectedRegiment) return;
      const reg = getRegiment();
      if (!reg) return;
      Military.remove(+selectedRegiment.dataset.state!, reg.i);
      selectedRegiment.remove();

      refreshEditors();
      Dialog.close("regimentEditor");
    }
  });
}

function dragRegiment(this: SVGGElement, event: D3DragEvent<SVGGElement, unknown, unknown>): void {
  select(this).raise();
  select(this.parentNode as Element).raise();

  const reg = regimentOf(this);
  if (!reg) return;
  const baseLine = selectedRegiment === this ? select("#viewbox").select("g#regimentBase > line") : null;

  event.on("drag", function (this: SVGGElement, dragEvent: D3DragEvent<SVGGElement, unknown, unknown>) {
    const { x, y } = dragEvent;
    if (!isInMap(x, y)) return;
    Military.move(reg.state, reg.i, x, y);
    this.setAttribute("transform", regimentTransform(reg));
    baseLine?.attr("x2", x).attr("y2", y);
  });
}

function dragBase(this: SVGCircleElement, event: D3DragEvent<SVGCircleElement, unknown, unknown>): void {
  const baseLine = select<SVGGElement, unknown>("#viewbox").select("g#regimentBase > line");
  const reg = getRegiment();
  if (!reg) return;

  event.on("drag", function (this: SVGCircleElement, dragEvent: D3DragEvent<SVGCircleElement, unknown, unknown>) {
    this.setAttribute("cx", String(dragEvent.x));
    this.setAttribute("cy", String(dragEvent.y));
    baseLine.attr("x1", String(dragEvent.x)).attr("y1", String(dragEvent.y));
  });

  event.on("end", (dragEvent: D3DragEvent<SVGCircleElement, unknown, unknown>) => {
    if (isInMap(dragEvent.x, dragEvent.y)) Military.setBase(reg.state, reg.i, dragEvent.x, dragEvent.y);
  });
}

const regimentOf = (el: SVGGElement): Regiment | undefined =>
  pack.states[+el.dataset.state!]?.military?.find(r => r.i === +el.dataset.id!);

const isInMap = (x: number, y: number) =>
  x >= 0 && y >= 0 && x <= options.map.graph.width && y <= options.map.graph.height;

function closeEditor(): void {
  select(Layers.get("debug").find()).selectAll("*").remove();
  select("#rotationControl").remove();
  select<SVGGElement, unknown>("#viewbox").selectAll("g#regimentBase").remove();
  const armiesSel = select(Layers.get("military").find());
  armiesSel.selectAll(":scope > g").classed("draggable", false);
  armiesSel.selectAll<SVGGElement, unknown>("g>g").call(drag<SVGGElement, unknown>().on("drag", null));
  ensureEl("regimentAdd").classList.remove("pressed");
  ensureEl("regimentAttack").classList.remove("pressed");
  ensureEl("regimentAttach").classList.remove("pressed");
  for (const key of ["regimentAdd", "regimentAttack", "regimentMerge"]) StatusLine.unpin(key);
  applyDefaultViewboxEvents();
  selectedRegiment = null;
  Dialog.destroy("regimentEditor");
}

/** Open the regiment's editor ready to pick the regiment it attacks */
function attackFrom(selector: string): void {
  editRegiment(selector);
  if (selectedRegiment) toggleAttack();
}

export const RegimentEditor = { open: editRegiment, attack: attackFrom };
