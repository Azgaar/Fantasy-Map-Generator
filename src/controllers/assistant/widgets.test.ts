// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  reveal: vi.fn(() => true),
  mark: vi.fn(() => true),
  clear: vi.fn(),
  run: vi.fn(),
  openGood: vi.fn(async (_id: number) => {}),
  image: vi.fn(async () => "data:image/png;base64,AA")
}));
vi.mock("@/ui/app-commands", () => ({
  App: {
    mapCommands: [
      { id: "editHeightmapButton", name: "Edit Heightmap", run: mocks.run },
      { id: "newMap", name: "Generate New Map", run: mocks.run }
    ],
    isLinkable: ({ id }: { id: string }) => id !== "newMap"
  }
}));
vi.mock("@/ui/map/reveal", () => ({
  reveal: vi.fn(),
  revealEntity: mocks.reveal,
  openEntity: ({ type, id }: { type: string; id: number }) => (type === "good" ? mocks.openGood(id) : undefined),
  markEntities: mocks.mark,
  clearEntityMarks: mocks.clear
}));
vi.mock("@/ui/tooltips", () => ({ tip: vi.fn(), loadingTip: { start: vi.fn(), end: vi.fn() } }));
vi.mock("@/renderers/draw-goods", () => ({ goodBadge: ({ icon }: { icon: string }) => `<use href="#${icon}"/>` }));
vi.mock("@/services/io/export", () => ({ ExportMap: { getRegionImage: mocks.image } }));

import type { Widget } from "@/services/assistant/chats";
import { AssistantWidgets } from "./widgets";

const answer = (text: string, live = true) => AssistantWidgets.answer(text, live);
type Entities = Extract<Widget, { type: "entities" }>;
const widget = (): Entities => ({ type: "entities", title: "Ports <b>", entities: ["burg:1", "burg:2"] });
const at = (index = 0, live = true, canAsk = true) => ({ index, live, canAsk });
const dom = (html: string) => {
  document.body.innerHTML = html;
  return document.body;
};

beforeEach(() => {
  vi.clearAllMocks();
  AssistantWidgets.clearMarks();
  globalThis.pack = {
    burgs: [
      0,
      { i: 1, name: "Vel", state: 1 },
      { i: 2, name: "Orn", removed: true },
      { i: 3, name: "Twin" },
      { i: 4, name: "Twin" }
    ],
    states: [
      { i: 0, name: "Neutrals" },
      { i: 1, name: "Orwin", fullName: "Kingdom of Orwin" }
    ]
  } as unknown as typeof pack;
  pack.burgs[1] = { ...pack.burgs[1], cell: 1 } as (typeof pack.burgs)[number];
  globalThis.options = {
    map: {
      goods: [{ i: 0, name: "Salt", color: "#fff", icon: "glyph-1f9c2" }],
      graph: { width: 1000, height: 500 }
    }
  } as unknown as typeof options;
});

it("links a live entity and keeps just the label otherwise", () => {
  expect(answer("[<Vel>](burg:1)")).toContain('data-action="entity" data-id="burg:1"');
  expect(answer("[<Vel>](burg:1)")).toContain(">&lt;Vel&gt;</button>");
  expect(answer("[Vel](burg:1)", false)).toBe("<p>Vel</p>");
  expect(answer("[Orn](burg:2)")).toBe("<p>Orn</p>");
});

it("links a named entity only under a label matching its name", () => {
  expect(answer("[Orwin](state:1)")).toContain('data-id="state:1"');
  expect(answer("[Kingdom of **Orwin**](state:1)")).toContain('data-id="state:1"');
  expect(answer("[Vel](state:1)")).toBe("<p>Vel</p>");
});

it("turns a key written as text into a link named after its entity", () => {
  const link = (id: string, label: string) => new RegExp(`data-id="${id}"[^>]*><span[^>]*></span>${label}</button>`);
  expect(answer("Orwin (state:1) is old")).toMatch(link("state:1", "Orwin"));
  expect(answer("Orwin (state:1) is old")).not.toContain("(");
  expect(answer("**Vel** ([burg:1](burg:1))")).toMatch(
    /<strong><button[^>]*data-id="burg:1"[^>]*>.*Vel<\/button><\/strong>/
  );
  expect(answer("[burg:1](burg:1) and state:1")).toMatch(link("burg:1", "Vel"));
  expect(answer("[burg:1](burg:1) and state:1")).toMatch(link("state:1", "Orwin"));
  expect(answer("A town (burg:1).")).toBe("<p>A town.</p>");
  expect(answer("Orwin (state:1)", false)).toBe("<p>Orwin</p>");
  expect(answer("`state:1` and [Vel](burg:1)")).toContain("<code>state:1</code>");
});

it("leaves a key without a usable id as its label", () => {
  expect(answer("[Vel](burg:?)")).toBe("<p>Vel</p>");
});

it("links only allowed commands, and leaves unknown schemes alone", () => {
  expect(answer("[Heightmap](command:editHeightmapButton)")).toContain(
    'data-action="command" data-id="editHeightmapButton"'
  );
  expect(answer("[Heightmap](command:editHeightmapButton)", false)).toContain('data-action="command"');
  expect(answer("[New](command:newMap)")).toBe("<p>New</p>");
  expect(answer("[x](other:1)")).toBe("<p>[x](other:1)</p>");
});

it("lists a widget's entities, marking the gone ones", () => {
  const html = AssistantWidgets.html(widget(), at(3));
  expect(html).toContain("Ports &lt;b&gt;");
  expect(html).toContain('data-id="burg:1"');
  expect(html).toContain('<li class="gone">burg:2</li>');
  expect(html).toContain('data-index="3" aria-pressed="false"');
});

it("keeps a widget of another map inert", () => {
  const html = AssistantWidgets.html(widget(), at(0, false));
  expect(html).not.toContain('data-action="entity"');
  expect(html).toContain("Its map is not open");
  expect(html).toMatch(/aria-pressed="false" disabled/);
});

it("rings one widget's entities at a time and clears them on the second press", () => {
  const first = widget();
  const second = widget();
  AssistantWidgets.toggleMarks(first);
  expect(mocks.mark).toHaveBeenCalledWith([{ type: "burg", id: 1 }], undefined);
  expect(AssistantWidgets.html(first, at())).toContain('aria-pressed="true"');
  AssistantWidgets.toggleMarks(second);
  expect(AssistantWidgets.html(first, at())).toContain('aria-pressed="false"');
  AssistantWidgets.toggleMarks(second);
  expect(mocks.clear).toHaveBeenCalled();
  expect(AssistantWidgets.html(second, at())).toContain('aria-pressed="false"');
});

it("reveals an entity on click, and opens the editor of one with no place on the map", () => {
  AssistantWidgets.openEntity("burg:1");
  expect(mocks.reveal).toHaveBeenCalledWith({ type: "burg", id: 1 }, undefined);
  expect(mocks.openGood).not.toHaveBeenCalled();
  AssistantWidgets.openEntity("burg:2");
  expect(mocks.reveal).toHaveBeenCalledTimes(1);
  mocks.reveal.mockReturnValueOnce(false);
  AssistantWidgets.openEntity("good:0");
  expect(mocks.openGood).toHaveBeenCalledWith(0);
});

it("runs only allowed commands", () => {
  AssistantWidgets.runCommand("newMap");
  expect(mocks.run).not.toHaveBeenCalled();
  AssistantWidgets.runCommand("editHeightmapButton");
  expect(mocks.run).toHaveBeenCalledTimes(1);
});

it("keeps a card of another map inert", () => {
  const card = dom(AssistantWidgets.html({ type: "card", entity: "state:1" }, at(0, false)));
  expect(card.querySelector("dl")).toBeNull();
  expect(card.textContent).toContain("Its map is not open");
});

it("offers choices until one is picked; a proposal choice needs the map, a question needs the chat", () => {
  const choices: Widget = {
    type: "choices",
    title: "Rename Vel",
    choices: [
      { label: "Saltmere", operations: [{ op: "Burgs.rename", args: [1, "Saltmere"] }] },
      { label: "Tell me more" }
    ]
  };
  const enabled = (context: ReturnType<typeof at>) =>
    [...dom(AssistantWidgets.html(choices, context)).querySelectorAll("button")].map(button => !button.disabled);
  expect(enabled(at())).toEqual([true, true]);
  expect(enabled(at(0, true, false))).toEqual([true, false]);
  expect(enabled(at(0, false, true))).toEqual([false, true]);
  choices.picked = 1;
  const picked = dom(AssistantWidgets.html(choices, at()));
  expect(enabled(at())).toEqual([false, false]);
  expect(picked.querySelector('[aria-pressed="true"]')?.textContent).toBe("Tell me more");
});

it("draws an inset once, framed around its entity within the map, and rings the entity", async () => {
  pack.burgs[1] = { ...pack.burgs[1], x: 10, y: 250 } as (typeof pack.burgs)[number];
  const inset: Widget = { type: "inset", title: "Vel", entity: "burg:1" };
  document.body.innerHTML = AssistantWidgets.html(inset, at());
  expect(document.body.textContent).toContain("Drawing the map…");
  await vi.waitFor(() => expect(document.querySelector(".assistantInset img")).not.toBeNull());
  const [region] = mocks.image.mock.calls[0] as unknown as [
    { x0: number; x1: number; y0: number; y1: number; width: number }
  ];
  expect(region.x0).toBe(0); // pushed inside the map rather than centred off its edge
  expect((region.x1 - region.x0) / (region.y1 - region.y0)).toBeCloseTo(480 / 300);
  expect(document.querySelector(".assistantInset circle")?.getAttribute("cx")).toBe("10");
  AssistantWidgets.html(inset, at());
  expect(mocks.image).toHaveBeenCalledTimes(1);
});
