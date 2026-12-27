// The map in print: a page of its size, with the canvases drawn for paper
import { Layers } from "@/renderers/layers/layers";
import { viewport } from "@/renderers/viewport/viewport";

// macOS applies the masks of a Chrome PDF to a corner of the page only. A filter, even one that does nothing, makes Chrome
// put the map there as one picture. Others print the masks well, and Firefox would make that picture coarse
const IS_CHROME = navigator.userAgent.includes("Chrome");
const PICTURE = IS_CHROME ? "@media print { #map { filter: opacity(1) } }" : "";

const page = document.head.appendChild(document.createElement("style"));

function setPrinting(isPrinting: boolean): void {
  viewport.isPrinting = isPrinting;
  page.textContent = `@page { size: ${viewport.width}px ${viewport.height}px; margin: 0 } ${PICTURE}`; // or paper cuts the map
  Layers.setCamera(viewport); // a canvas goes on paper only when it is just drawn
}

window.addEventListener("beforeprint", () => setPrinting(true));
window.addEventListener("afterprint", () => setPrinting(false));
