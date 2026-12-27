// @vitest-environment jsdom
import { expect, test } from "vitest";
import { StandIns } from "./stand-ins";

test("an edited label keeps its element as its text, lines and group change", () => {
  document.body.innerHTML = "<svg><g></g></svg>";
  const group = document.querySelector("g")!;
  const standIns = new StandIns();
  const markup = (name: string, text: string) =>
    `<g data-group="town">${name === "town" ? text : ""}</g><g data-group="city">${name === "city" ? text : ""}</g>`;

  standIns.show(group, markup("town", '<text id="burgLabel1" x="1">Old</text>'));
  const element = document.getElementById("burgLabel1")!;
  standIns.show(group, markup("city", '<text id="burgLabel1"><tspan>New</tspan><tspan>town</tspan></text>'));
  expect(group.innerHTML).toBe(markup("city", '<text id="burgLabel1"><tspan>New</tspan><tspan>town</tspan></text>'));
  standIns.show(group, markup("town", '<text id="burgLabel1">Plain</text>'));
  expect(group.innerHTML).toBe(markup("town", '<text id="burgLabel1">Plain</text>'));
  expect(document.getElementById("burgLabel1")).toBe(element);
});
