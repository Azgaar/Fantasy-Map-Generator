import { viewport } from "@/renderers/viewport/viewport";

const IS_FIREFOX = navigator.userAgent.includes("Firefox");
const MASKS = "mask#land, mask#water, mask#sea, mask#stateBordersMask";

/** Firefox drops oversized masks at high zoom (the ocean turns white), so there they end with the view */
class FeatureMaskFitter {
  fit(): void {
    if (!IS_FIREFOX) return;
    const { x, y, width, height, scale } = viewport;
    const attrs = {
      maskUnits: "userSpaceOnUse",
      x: String((-x - 1) / scale),
      y: String((-y - 1) / scale),
      width: String((width + 2) / scale),
      height: String((height + 2) / scale)
    };
    for (const mask of document.querySelector("#map")?.querySelectorAll(MASKS) ?? []) {
      for (const [name, value] of Object.entries(attrs)) mask.setAttribute(name, value);
    }
  }

  /** Save and export clones get the complete masks back */
  restore(root: ParentNode): void {
    if (!IS_FIREFOX) return;
    for (const mask of root.querySelectorAll(MASKS)) {
      for (const name of ["maskUnits", "x", "y", "width", "height"]) mask.removeAttribute(name);
    }
  }
}

export const FeatureMasks = new FeatureMaskFitter();
