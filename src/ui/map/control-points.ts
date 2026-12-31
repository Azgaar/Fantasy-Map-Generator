// Editing handles on #controls: the path editors' draggable #controlPoints and the #controlCells their path crosses
import { select } from "d3";
import { Layers } from "@/renderers/layers/layers";

const controls = () => select(Layers.get("controls").find());

/** Add the #controlPoints group: a path and its draggable circles */
export function addControlPoints() {
  return controls()
    .append("g")
    .attr("id", "controlPoints")
    .html(
      /* html */ `<style>
    #controlPoints {
      fill: #ff0000;
      stroke: #841f1f;
      stroke-width: var(--px);
      cursor: move;
      opacity: 0.8;
    }

    #controlPoints > path {
      fill: none;
      stroke: #0a0909;
      stroke-width: calc(2 * var(--px));
      opacity: 0.4;
      cursor: pointer;
    }

    #controlPoints > circle {
      r: calc(3 * var(--px));
    }

    #controlPoints > circle:hover {
      stroke: #2c0808;
    }
    </style>`
    );
}

/** Add the #controlCells group: the cells a path passes, highlighted */
export function addControlCells() {
  return controls()
    .append("g")
    .attr("id", "controlCells")
    .attr("pointer-events", "none")
    .attr("fill", "#82c8ff80")
    .attr("stroke", "none");
}
