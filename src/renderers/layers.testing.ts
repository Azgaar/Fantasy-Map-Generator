// Test double for the layers registry: `get` returns real layers, which find their groups by layer id
import { Layer } from "./layer";

export const layerLookup = {
  get: (id: string) => new Layer({ id, parent: "viewbox" }),
  standIn: () => false
};
