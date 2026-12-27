// Map mode shared by the states and provinces editors: click the annexing entity, then the ones it absorbs
import { select } from "d3";
import { Pack } from "@/model/graph/pack-generator";
import { Layers } from "@/renderers/layers/layers";
import { StatusLine } from "@/ui/status-line";
import { toast } from "@/ui/toasts";
import { ensureEl } from "@/utils/node-utils";
import { getMapPoint } from "./map-pointer";
import { applyDefaultViewboxEvents } from "./viewbox-events";

interface AnnexTips {
  start: string;
  pickLand: string;
  nothingHere: string;
  annexing: (name: string) => string;
  isParent: (name: string) => string;
}

interface AnnexModeOptions {
  buttonId: string;
  bodySectionId: string;
  tips: AnnexTips;
  ownerOf: (cellId: number) => number;
  colorOf: (id: number) => string;
  nameOf: (id: number) => string;
  rejectReason?: (parentId: number, id: number) => string | undefined;
  commit: (parentId: number, annexed: number[]) => void;
}

export function createAnnexMode(config: AnnexModeOptions) {
  const { buttonId, bodySectionId, tips, ownerOf, colorOf, nameOf, rejectReason, commit } = config;
  let active = false;
  let parent = 0;
  const staged = new Set<number>();

  const preview = () => select(Layers.get("controls").find()).select("g.annex-preview");

  function toggle(): void {
    if (active) finish();
    else enter();
  }

  function enter(): void {
    active = true;
    options.app.mode = "annex";
    ensureEl(buttonId).classList.add("pressed");
    select(Layers.get("controls").find()).append("g").attr("class", "annex-preview");
    StatusLine.pin("annex", tips.start);
    select<SVGElement, unknown>("#viewbox").style("cursor", "crosshair").on("click", onClick);
    setRowsInert(true);
  }

  function onClick(event: MouseEvent): void {
    const [x, y] = getMapPoint(event);
    const cell = Pack.findCell(x, y);
    if (cell === undefined || pack.cells.h[cell] < 20) {
      toast(tips.pickLand, "error");
      return;
    }

    const id = ownerOf(cell);
    if (!id) {
      toast(tips.nothingHere, "error");
      return;
    }

    if (!parent) {
      parent = id;
      drawEntity(id, "annex-parent", 0.3);
      StatusLine.pin("annex", tips.annexing(nameOf(id)));
      return;
    }

    if (id === parent) {
      toast(tips.isParent(nameOf(id)), "error");
      return;
    }

    const reason = rejectReason?.(parent, id);
    if (reason) {
      toast(reason, "error");
      return;
    }

    if (staged.has(id)) {
      staged.delete(id);
      preview().select(`g[data-id='${id}']`).remove();
    } else {
      staged.add(id);
      drawEntity(id, "annex-child", 0.7);
    }

    if (!event.shiftKey) finish();
  }

  function drawEntity(id: number, className: string, opacity: number): void {
    const color = colorOf(parent);
    const group = preview().append("g").attr("data-id", id).attr("class", className).attr("opacity", opacity);
    const { h } = pack.cells;
    for (let i = 0; i < h.length; i++) {
      if (h[i] < 20 || ownerOf(i) !== id) continue;
      group
        .append("polygon")
        .attr("points", String(Pack.getPolygon(i)))
        .attr("fill", color)
        .attr("stroke", color);
    }
  }

  function setRowsInert(inert: boolean): void {
    ensureEl(bodySectionId)
      .querySelectorAll<HTMLElement>("div > input, select, span, svg")
      .forEach(e => {
        if (inert) e.style.pointerEvents = "none";
        else e.style.removeProperty("pointer-events");
      });
  }

  function finish(): void {
    const parentId = parent;
    const annexed = [...staged];
    exit();
    if (parentId && annexed.length) commit(parentId, annexed);
  }

  function exit(): void {
    if (!active) return;
    active = false;
    options.app.mode = null;
    parent = 0;
    staged.clear();
    preview().remove();
    applyDefaultViewboxEvents();
    StatusLine.unpin("annex");
    setRowsInert(false);
    ensureEl(buttonId).classList.remove("pressed");
  }

  return { toggle, exit };
}
