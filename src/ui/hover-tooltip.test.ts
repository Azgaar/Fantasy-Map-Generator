// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { getDataTip, Tooltip } from "./hover-tooltip";
import { StatusLine } from "./status-line";

const cutTo = (element: HTMLElement, contentWidth: number) => {
  Object.defineProperty(element, "scrollWidth", { value: contentWidth });
  Object.defineProperty(element, "clientWidth", { value: 50 });
};

const pointer = (type: string, target: Element, init: PointerEventInit = {}) =>
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: "mouse", ...init }));

describe("data tip text", () => {
  test("a cut value leads the tip", () => {
    document.body.innerHTML =
      '<input data-tip="Religion supreme deity" value="Ligagosh <the> Supreme" style="overflow-x: hidden" />';
    const input = document.querySelector("input")!;
    cutTo(input, 120);
    expect(getDataTip(input)).toBe("Ligagosh &lt;the&gt; Supreme. Religion supreme deity");
  });

  test("a value that fits or spills over visibly is not repeated", () => {
    document.body.innerHTML =
      '<input data-tip="Deity" value="Ra" style="overflow-x: hidden" /><div data-tip="Area">167K mi²</div>';
    const input = document.querySelector("input")!;
    cutTo(input, 50);
    expect(getDataTip(input)).toBe("Deity");

    const area = document.querySelector<HTMLElement>("div[data-tip]")!;
    cutTo(area, 120);
    expect(getDataTip(area)).toBe("Area");
  });

  test("a cut label already named by the tip is not repeated", () => {
    document.body.innerHTML =
      '<div data-tip="Click to sort by Asentamientos"><span style="overflow-x: hidden">Asentamientos</span></div>';
    const label = document.querySelector("span")!;
    cutTo(label, 120);
    expect(getDataTip(label)).toBe("Click to sort by Asentamientos");
  });

  test("an element deep inside a tipped one shows its tip", () => {
    document.body.innerHTML = '<svg><g data-tip="Units Editor"><g><rect /></g></g></svg>';
    expect(getDataTip(document.querySelector("rect")!)).toBe("Units Editor");
  });

  test("a shortcut and the fast removal are told", () => {
    document.body.innerHTML = '<button data-tip="Remove" data-shortcut="Del" class="icon-trash-empty"></button>';
    expect(getDataTip(document.querySelector("button")!)).toBe(
      "Remove. Shortcut: Del. Shift+Click to remove without confirmation"
    );
  });
});

describe("hover tooltip", () => {
  const shown = () => Tooltip.text;

  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML =
      '<button id="a" data-tip="Add">+</button><button id="b" data-tip="Remove">-</button><div id="plain">x</div><svg id="map"><g id="scaleBar" data-tip="Units Editor"><rect/></g><path id="burg"/></svg><div id="statusLine"></div>';
    StatusLine.clear();
  });

  afterEach(() => {
    Tooltip.hide();
    vi.advanceTimersByTime(1000); // cools down
    vi.useRealTimers();
  });

  test("waits on a control, then a shown tooltip changes at once", () => {
    pointer("pointerover", document.getElementById("a")!);
    vi.advanceTimersByTime(900);
    expect(shown()).toBe("");
    vi.advanceTimersByTime(150);
    expect(shown()).toBe("Add");

    pointer("pointerover", document.getElementById("plain")!);
    vi.advanceTimersByTime(300); // still shown while leaving
    pointer("pointerover", document.getElementById("b")!);
    expect(shown()).toBe("Remove");
  });

  test("once the tooltip has hidden the next control waits again", () => {
    pointer("pointerover", document.getElementById("a")!);
    vi.advanceTimersByTime(1050);
    pointer("pointerover", document.getElementById("plain")!);
    vi.advanceTimersByTime(1050);
    expect(shown()).toBe("");

    pointer("pointerover", document.getElementById("b")!);
    expect(shown()).toBe("");
    vi.advanceTimersByTime(1050);
    expect(shown()).toBe("Remove");
  });

  test("leaving before the delay shows nothing", () => {
    pointer("pointerover", document.getElementById("a")!);
    pointer("pointerover", document.getElementById("plain")!);
    vi.advanceTimersByTime(1050);
    expect(shown()).toBe("");
  });

  test("a click or leaving the control hides it", () => {
    const button = document.getElementById("a")!;
    pointer("pointerover", button);
    vi.advanceTimersByTime(1050);
    pointer("pointerdown", button);
    expect(shown()).toBe("");

    pointer("pointerover", document.getElementById("b")!);
    vi.advanceTimersByTime(1050);
    expect(shown()).toBe("Remove");
    pointer("pointerover", document.getElementById("plain")!);
    vi.advanceTimersByTime(400);
    expect(shown()).toBe("Remove"); // lingers a moment
    vi.advanceTimersByTime(150);
    expect(shown()).toBe("");
  });

  test("coming back before it hides keeps it", () => {
    pointer("pointerover", document.getElementById("a")!);
    vi.advanceTimersByTime(1050);
    pointer("pointerover", document.getElementById("plain")!);
    vi.advanceTimersByTime(300);
    pointer("pointerover", document.getElementById("a")!);
    vi.advanceTimersByTime(1000);
    expect(shown()).toBe("Add");
  });

  test("a tapped control shows its tip at once for a while", () => {
    pointer("pointerover", document.getElementById("a")!, { pointerType: "touch" });
    pointer("pointerdown", document.getElementById("a")!, { pointerType: "touch" });
    pointer("pointerout", document.getElementById("a")!, { pointerType: "touch" }); // the finger lifts
    expect(shown()).toBe("Add");
    vi.advanceTimersByTime(3100);
    expect(shown()).toBe("");
  });

  test("a tip on the map goes to the status line, not by the pointer", () => {
    const line = () => document.getElementById("statusLine")!.textContent;
    pointer("pointerover", document.querySelector("#scaleBar rect")!);
    vi.advanceTimersByTime(1050);
    expect(shown()).toBe("");
    expect(line()).toBe("Units Editor");

    pointer("pointerover", document.getElementById("plain")!);
    expect(line()).toBe("");
  });

  test("leaving the map shows the mode's hint again", () => {
    const line = () => document.getElementById("statusLine")!.textContent;
    StatusLine.pin("paint", "Click to select, drag to paint");
    pointer("pointerover", document.getElementById("burg")!);
    StatusLine.readout("Biome: Taiga"); // the map hover
    expect(line()).toBe("Biome: Taiga");

    pointer("pointerover", document.getElementById("plain")!);
    expect(line()).toBe("Click to select, drag to paint");
  });

  test("a late tooltip of an element the pointer has left is not shown", () => {
    pointer("pointerover", document.getElementById("plain")!);
    Tooltip.show("Drag to other node to add parent", document.getElementById("a")!);
    expect(shown()).toBe("");
  });

  test("hiding another owner's tooltip leaves a control's alone", () => {
    pointer("pointerover", document.getElementById("a")!);
    vi.advanceTimersByTime(1050);
    Tooltip.hide(document.getElementById("b")!);
    expect(shown()).toBe("Add");
  });

  test("stays inside the window", () => {
    pointer("pointerover", document.getElementById("a")!, { clientX: window.innerWidth - 5, clientY: 10 });
    vi.advanceTimersByTime(1050);
    const element = document.getElementById("hoverTooltip")!;
    Object.defineProperty(element, "offsetWidth", { value: 100, configurable: true });
    pointer("pointermove", document.getElementById("a")!, { clientX: window.innerWidth - 5, clientY: 10 });
    const x = Number(/translate\((\d+)px/.exec(element.style.transform)?.[1]);
    expect(x + 100).toBeLessThanOrEqual(window.innerWidth);
  });
});
