// Dragging on the plates preview: a plate moves by any point of it, an arrow turns and stretches by its tip
import { Grid } from "@/model/graph/grid-generator";
import type { Plate } from "@/model/physical/tectonics/plates";
import { getArrowScale, getDrift, getDriftArrow, type PlatesView } from "@/renderers/tectonic-plates";
import { minmax } from "@/utils/number-utils";

/** a view with the plates its world was built from, so they can be changed and built again */
export type EditableView = PlatesView & { plates: Plate[] };

interface Grip {
  plate: number;
  part: "plate" | "tip";
}

interface Drag extends Grip {
  view: EditableView; // as it was when the drag began, but with the plates as they are now
  x: number;
  y: number;
  moved: boolean;
}

const TIP_REACH = 10; // px around the arrow tip
const MIN_MOVE = 3; // px, less is a click

/** `onMove` gets the plates on every step, `onDrop` is called once the pointer lets them go */
export function addPlateDragging(
  canvas: HTMLCanvasElement,
  getView: () => EditableView | null,
  onMove: (plates: Plate[]) => void,
  onDrop: () => void
): void {
  let drag: Drag | null = null;

  const getPoint = (event: PointerEvent): [number, number] => {
    const box = canvas.getBoundingClientRect();
    return [event.clientX - box.left, event.clientY - box.top];
  };

  canvas.addEventListener("pointerdown", event => {
    const view = getView();
    if (!view || event.button !== 0) return;
    const [x, y] = getPoint(event);
    const plates = structuredClone(view.plates);
    drag = { ...findGrip(canvas, view, x, y), view: { ...view, plates }, x, y, moved: false };
    canvas.setPointerCapture(event.pointerId);
  });

  canvas.addEventListener("pointermove", event => {
    const [x, y] = getPoint(event);
    if (!drag) {
      const view = getView();
      if (view) canvas.style.cursor = findGrip(canvas, view, x, y).part === "tip" ? "crosshair" : "grab";
      return;
    }

    if (!drag.moved && Math.hypot(x - drag.x, y - drag.y) < MIN_MOVE) return;
    drag.moved = true;
    const { plates } = drag.view;
    const plate = plates[drag.plate];
    if (drag.part === "tip")
      Object.assign(plate, getDrift(getDriftArrow(canvas, drag.view, drag.plate)!, x, y, getArrowScale(canvas)));
    else {
      canvas.style.cursor = "grabbing";
      plate.x = minmax(plate.x + (x - drag.x) / canvas.clientWidth, 0, 1);
      plate.y = minmax(plate.y + (y - drag.y) / canvas.clientHeight, 0, 1);
      [drag.x, drag.y] = [x, y];
    }
    onMove(structuredClone(plates));
  });

  const drop = () => {
    const moved = drag?.moved;
    drag = null;
    canvas.style.cursor = "";
    if (moved) onDrop();
  };
  canvas.addEventListener("pointerup", drop);
  canvas.addEventListener("pointercancel", drop);
}

function findGrip(canvas: HTMLCanvasElement, view: PlatesView, x: number, y: number): Grip {
  const tip = view.plates.findIndex((_, plate) => {
    const arrow = getDriftArrow(canvas, view, plate);
    return arrow && Math.hypot(arrow.tipX - x, arrow.tipY - y) < TIP_REACH;
  });
  if (tip >= 0) return { plate: tip, part: "tip" };

  const { width, height } = view.size;
  const cell = Grid.findCell((x / canvas.clientWidth) * width, (y / canvas.clientHeight) * height, view.graph);
  return { plate: view.plateOf[cell], part: "plate" };
}
