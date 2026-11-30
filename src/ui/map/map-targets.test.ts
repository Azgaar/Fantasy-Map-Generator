// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { resolveTarget } from "./map-targets";

describe("map event targets", () => {
  it.each([
    ['<g id="burgIcons"><g data-id="0"><circle id="target"/></g></g>', { type: "burg", id: 0 }],
    [
      '<g id="labels"><text data-label-type="burg" data-id="2"><tspan id="target"/></text></g>',
      { type: "burg", id: 2 }
    ],
    [
      '<g id="labels"><text data-label-type="added" data-id="3"><tspan id="target"/></text></g>',
      { type: "addedLabel", id: 3 }
    ],
    ['<g id="coastline"><g><use id="target" data-f="1"/></g></g>', { type: "feature", id: 1 }],
    ['<g id="markers"><g id="marker0"><g><g><path id="target"/></g></g></g></g>', { type: "marker", id: 0 }],
    ['<g id="journeys"><g id="journey2"><path id="segment2_5"/></g></g>', { type: "journey", id: 2 }],
    ['<g id="ice"><polygon id="target" data-id="2"/></g>', { type: "ice", id: 2 }],
    ['<g id="terrain"><use id="target" data-id="5"/></g>', { type: "relief", id: 5 }],
    ['<g id="goodsIcons"><g data-i="3"><use id="target"/></g></g>', { type: "good", id: 3 }],
    ['<g id="goodsBurgs"><g data-id="1"><use id="target"/></g></g>', { type: "burg", id: 1 }],
    ['<g id="emblems"><g id="stateEmblems"><use id="target" data-i="1"/></g></g>', { type: "state", id: 1 }],
    ['<g id="emblems"><g id="burgEmblems"><use id="target" data-i="4"/></g></g>', { type: "burg", id: 4 }],
    ['<g id="ruler"><g></g><g><path id="target"/></g></g>', { type: "measurer", id: 1 }]
  ])("resolves nested SVG markup %s", (markup, expected) => {
    document.body.innerHTML = `<svg id="map"><g id="viewbox">${markup}</g></svg>`;
    const target = document.getElementById("target") || document.getElementById("segment2_5");
    expect(resolveTarget(target)).toEqual(expected);
  });

  it("does not confuse a layer or untyped data-id with an entity", () => {
    document.body.innerHTML = '<svg id="map"><g id="viewbox"><g id="rivers"><path data-id="2"/></g></g></svg>';
    expect(resolveTarget(document.querySelector("path"))).toBeUndefined();
    expect(resolveTarget(null)).toBeUndefined();
  });
});
