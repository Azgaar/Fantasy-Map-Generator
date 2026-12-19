// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import type { Proposal } from "@/services/assistant/chats";

vi.mock("./proposals", () => ({ Proposals: { ready: () => true } }));
vi.mock("@/model/icons", () => ({ Icons: { html: () => "" } }));
vi.mock("@/model/map-entities", () => ({
  MapEntities: {
    parseKey: (key: string) => ({ type: key.split(":")[0], id: Number(key.split(":")[1]) }),
    get: () => undefined
  }
}));
vi.stubGlobal("pack", {});

const { ProposalCard } = await import("./proposal-card");

const card = (change: Proposal["change"]) => {
  const proposal: Proposal = { number: 1, mapId: 1, summary: "Notes", operations: [], change, state: "proposed" };
  const host = document.createElement("div");
  host.innerHTML = ProposalCard.html(proposal, 0, 1);
  return host;
};

it("renders a note in the notes subset as HTML", () => {
  const host = card([
    { key: "marker:1", entity: "Marker", field: "note", before: "", after: "<p><b>Old</b> ruin</p>" }
  ]);
  expect(host.querySelector(".assistantNotePreview b")?.textContent).toBe("Old");
});

it("escapes a note outside the notes subset, also on an added entity", () => {
  const unsafe = `<img src="x" onerror="alert(1)">`;
  const host = card([
    { key: "marker:1", entity: "Marker", field: "note", before: "", after: unsafe },
    { key: "burg:2", entity: "Burg", field: "", before: undefined, after: { i: 2, note: unsafe } }
  ]);
  const previews = [...host.querySelectorAll(".assistantNotePreview")];
  expect(previews).toHaveLength(2);
  for (const preview of previews) {
    expect(preview.querySelector("img")).toBeNull();
    expect(preview.textContent).toBe(unsafe);
  }
});

it("loads no remote image before the note is applied", () => {
  const host = card([
    {
      key: "marker:1",
      entity: "Marker",
      field: "note",
      before: "",
      after: `<p>Map <img src="https://x.test/a.png" alt="sketch"></p>`
    }
  ]);
  const preview = host.querySelector(".assistantNotePreview")!;
  expect(preview.querySelector("img")).toBeNull();
  expect(preview.textContent).toBe("Map [sketch]");
});

it("sums up what follows a climate change after its inputs", () => {
  vi.stubGlobal("options", { map: { units: { temperature: { unit: "°C" } } } });
  const change = [
    { key: "river:1", entity: "River", field: "name", before: "Vel", after: "Orn" },
    { key: "river:1", entity: "River", field: "length", before: 1, after: 2 },
    { key: "river:2", entity: "River", field: "", before: { i: 2 }, after: undefined },
    { key: "river:3", entity: "River", field: "", before: undefined, after: { i: 3 } },
    { key: "cells", entity: "Cells", field: "fl", before: { 1: 1 }, after: { 1: 2 } },
    { key: "cells", entity: "Cells", field: "biome", before: { 1: 1 }, after: { 1: 2 } },
    { key: "climate", entity: "Climate", field: "temperature.equator", before: 27, after: 5 },
    {
      key: "climate",
      entity: "Climate",
      field: "anomalies",
      after: [{ temperature: 8, precipitation: -300 }],
      append: true
    }
  ];
  expect(ProposalCard.text(change).split("\n")).toEqual([
    "Climate · Temperature equator: 27°C → 5°C",
    "Climate · Anomalies: + 1 item (+8 °C, -300 mm a year)",
    "Rivers: 1 added, 1 removed, 1 changed",
    "Cells · Biome: 1 cell"
  ]);
  expect(card(change).querySelector(".assistantChangeMore")).toBeNull();
});
