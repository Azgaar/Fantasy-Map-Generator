import { expect, it, vi } from "vitest";

vi.mock("@/ui/app-commands", () => ({
  App: {
    mapCommands: [
      { id: "editHeightmapButton", name: "Edit Heightmap" },
      { id: "newMap", name: "New map" }
    ],
    isLinkable: ({ name }: { name: string }) => name.startsWith("Edit ")
  }
}));

vi.mock("@/controllers/assistant/style-reference", () => ({
  styleOverview: () => "overview",
  styleFields: (elements: string[]) => `fields of ${elements}`
}));

import { readDocs } from "./docs";

it("returns data-model sections and extra topics, ignoring case and field-index suffixes", async () => {
  const result = await readDocs(["burgs", "States (regiment)", "Globals"]);
  expect(result).toContain("## Burgs");
  expect(result).toContain("## States");
  expect(result).toContain("pack: PackedGraph;");
});

it("serves the style overview, or the fields of the elements named", async () => {
  expect(await readDocs(["styles"])).toBe("overview");
  expect(await readDocs(["Styles: ocean, labels"])).toBe("fields of ocean,labels");
});

it("lists the commands a command link may name", async () => {
  const commands = await readDocs(["commands"]);
  expect(commands).toContain("editHeightmapButton: Edit Heightmap");
  expect(commands).not.toContain("newMap");
});

it("lists only the asked models' operations, with types only when they name one", async () => {
  const rivers = await readDocs(["Operations: Rivers, lore"]);
  expect(rivers).toContain("Rivers.setWidth(riverId: number");
  expect(rivers).toContain("Lore.setYear(year: number)");
  expect(rivers).not.toContain("Burgs.rename");
  expect(rivers).not.toContain("interface EmblemCharge");
  expect(await readDocs(["Operations: Markers"])).toContain("type MarkerDetails");
  expect(await readDocs(["Operations: Dragons"])).toContain("Unknown topics: Operations: Dragons");
});
