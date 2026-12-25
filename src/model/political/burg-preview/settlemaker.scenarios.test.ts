import { expect, it } from "vitest";
import { generateMap, living } from "@/model/real-map.testing";
import { SETTLEMAKER_URL, Settlemaker } from "./settlemaker";

async function decode(link: string) {
  const bytes = Uint8Array.from(Buffer.from(link.slice(`${SETTLEMAKER_URL}#i=`.length), "base64url"));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return JSON.parse(await new Response(stream).text()).burg;
}

it("describes the burgs of a real map, the ports with their water", async () => {
  await generateMap({ seed: "settlemaker-1", template: "archipelago", points: 2000 });
  const burgs = living(pack.burgs).filter((_, i) => i % 5 === 0);
  expect(burgs.some(({ port }) => port)).toBe(true);
  for (const burg of burgs) {
    const { name, population, harbourWaterKind, waterContext, coastlineGeometry, rivers } = await decode(
      await Settlemaker.getLink(burg)
    );
    expect(name).toBe(burg.name);
    expect(population).toBeGreaterThan(0);
    expect(Boolean(harbourWaterKind), `port ${burg.i}`).toBe(Boolean(burg.port));
    // what is not finite turns null
    expect(JSON.stringify([waterContext, coastlineGeometry, rivers])).not.toContain("null");
  }
});
