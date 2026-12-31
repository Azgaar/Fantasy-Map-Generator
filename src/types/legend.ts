export type LegendItem = [id: string | number, color: string, label: string];

/** A box's bottom-right corner in % of the canvas. `dragged` marks a spot the user chose themselves */
export type LegendPosition = { x: number; y: number; dragged?: boolean };

export interface Legend {
  name: string; // the box title, unique among the boxes
  items: LegendItem[];
}
