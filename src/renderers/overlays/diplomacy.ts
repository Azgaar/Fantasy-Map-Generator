// Diplomacy view: states colored by their relation to one state
import { color as d3Color } from "d3";
import { NO_RELATION_COLOR, RELATIONS } from "@/data/diplomacy";
import { Layers } from "@/renderers/layers";
import { findEl } from "@/utils/node-utils";
import { getVertexPath } from "@/utils/path-utils";

const MARK_ID = "diplomacyMark";

let markedState = 0;

/** Color states by their relation to the state and mark it */
export function showRelations(stateId: number): void {
  for (const state of pack.states) {
    if (!state.i || state.removed) continue;
    const relation = state.diplomacy?.[stateId];
    const color = (relation && RELATIONS[relation]?.color) || NO_RELATION_COLOR;

    findEl(`state${state.i}`)?.setAttribute("fill", color);
    findEl(`state-gap${state.i}`)?.setAttribute("stroke", color);
    findEl(`state-border${state.i}`)?.setAttribute("stroke", d3Color(color)!.darker().hex());
  }

  markState(stateId);
}

// Keep the animation running when a diplomatic colour changes.
function markState(stateId: number): void {
  const partners = new Set((pack.states[stateId]?.tradePartners ?? []).filter(id =>
    id && id !== stateId && pack.states[id] && !pack.states[id].removed
  ));
  const signature = [...partners].join(",");
  if (stateId === markedState && findEl(MARK_ID)?.getAttribute("data-partners") === signature) return;
  removeRelationsMark();
  markedState = stateId;

  const outlines = new Map<number, number[]>([[stateId, []]]);
  for (const id of partners) outlines.set(id, []);
  for (const cell of pack.cells.i) outlines.get(pack.cells.state[cell])?.push(cell);
  const d = getVertexPath(outlines.get(stateId)!, pack);
  if (!d) return;

  const partnerPaths = [...partners].map(id => {
    const cells = outlines.get(id)!;
    if (!cells.length) return "";
    const path = getVertexPath(cells, pack);
    if (!path) return "";
    return /* html */ `<g data-trade-partner="${id}" stroke-linejoin="round">
      <path d="${path}" stroke="#073b46" stroke-width="2.6" stroke-opacity=".8" />
      <path d="${path}" stroke="#75fff0" stroke-width="1.8" stroke-dasharray="4 4">
        <animate attributeName="stroke-dashoffset" from="0" to="8" dur="1.4s" repeatCount="indefinite" />
        <animate attributeName="stroke-opacity" values=".5;1;.5" dur="1.8s" repeatCount="indefinite" />
      </path>
    </g>`;
  }).join("");

  Layers.get("debug")
    .find()
    ?.insertAdjacentHTML(
      "beforeend",
      /* html */ `<g id="${MARK_ID}" data-partners="${signature}" pointer-events="none" fill="none">
      ${partnerPaths}
      <path d="${d}" stroke="#fff" stroke-width="3" stroke-opacity=".8" />
      <path d="${d}" stroke="#000" stroke-width="2" stroke-dasharray="8 6">
        <animate attributeName="stroke-dashoffset" from="0" to="-14" dur="0.7s" repeatCount="indefinite" />
      </path>
    </g>`
    );
}

export function removeRelationsMark(): void {
  markedState = 0;
  findEl(MARK_ID)?.remove();
}
