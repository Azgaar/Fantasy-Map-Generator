// The splash overlay shown while a map is being generated
import { select } from "d3";
import { ensureEl } from "@/utils/node-utils";

const fade = (id: string, opacity: number, duration: number) =>
  select(`#${id}`).transition().duration(duration).style("opacity", String(opacity));

export function showLoading(): void {
  ensureEl("loading").hidden = false;
  fade("loading", 1, 200);
  fade("optionsContainer", 0, 100);
  fade("statusLine", 0, 200);
}

export function hideLoading(): void {
  // faded out but still rendered, its animations would redraw the page on every frame
  fade("loading", 0, 3000).on("end", () => {
    ensureEl("loading").hidden = true;
  });
  fade("optionsContainer", 1, 2000);
  fade("statusLine", 1, 3000);
}
