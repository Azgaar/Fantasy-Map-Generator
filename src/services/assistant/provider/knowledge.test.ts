import { expect, it } from "vitest";
import { searchHelp } from "./knowledge";

it("returns the best-matching Knowledge Base sections and other matching headings", async () => {
  const result = await searchHelp("change the land heightmap");
  expect(result).toContain("### How can I change the land?");
  expect(result).toContain("Other matches");
});

it("reports a query that matches nothing", async () => {
  expect(await searchHelp("zzqx")).toContain("No help sections match");
});
