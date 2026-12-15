import { Biomes } from "@/model/physical/biomes-generator";
import { Features } from "@/model/physical/features-generator";
import { Rivers } from "@/model/physical/river-generator";
import { Climate } from "./climate";

/** The climate again from its inputs, and the map data that follows it: rivers, biomes, lakes. Draws nothing */
export function updateClimate(): void {
  Climate.generate();
  const heights = new Uint8Array(pack.cells.h);
  Rivers.generate(true, Rivers.getLocked());
  Rivers.specify();
  pack.cells.h = new Float32Array(heights);
  Biomes.define();
  Features.defineGroups();
  Features.defineNames();
}
