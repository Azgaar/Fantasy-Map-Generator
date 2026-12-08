import { Layers } from "./layers";
import { ViewportLayers } from "./viewport/viewport-renderer";

interface Presentation {
  render: () => boolean;
  clear: () => void;
}

/** Optional live presentation. Camera changes leave static SVG alone; export clones get vectors. */
export function createPrimitivePresentation(
  id: "precipitation" | "population",
  materialize: (root: SVGGElement) => void
) {
  let presentation: Presentation | undefined;
  let drawn = false;
  ViewportLayers.register({
    id,
    render: ({ root }) => {
      if (root === document || !drawn || !Layers.isOn(id)) return;
      const group = Layers.get(id).find(root);
      if (!group) return;
      group.querySelectorAll("[data-native-primitives]").forEach(node => {
        node.remove();
      });
      materialize(group);
    }
  });
  return {
    render() {
      drawn = true;
      return presentation?.render() ?? false;
    },
    clear() {
      drawn = false;
      presentation?.clear();
    },
    install(next: Presentation) {
      if (presentation) throw new Error(`${id} presentation already installed`);
      presentation = next;
      return () => {
        if (presentation !== next) return;
        presentation = undefined;
        next.clear();
        Layers.draw(id);
      };
    }
  };
}
