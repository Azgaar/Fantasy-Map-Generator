type View = { x: number; y: number; scale: number; width: number; height: number };

export class ReliefSurfaceCache {
  private frame?: { view: View; dpr: number; width: number; height: number; marginX: number; marginY: number };
  private paints = 0;
  private reuses = 0;
  readonly maxPixels = 16 * 1024 * 1024;

  constructor(private readonly maxSize: number) {}

  plan(view: View, dpr: number) {
    const old = this.frame;
    if (old && old.width === view.width && old.height === view.height && old.dpr === dpr) {
      const ratio = view.scale / old.view.scale;
      const x = view.x - old.view.x * ratio;
      const y = view.y - old.view.y * ratio;
      const guardX = Math.min(24, (old.marginX * ratio) / 2);
      const guardY = Math.min(24, (old.marginY * ratio) / 2);
      if (
        ratio >= 0.75 &&
        ratio <= 1.5 &&
        x <= -guardX &&
        y <= -guardY &&
        x + old.view.width * ratio >= view.width + guardX &&
        y + old.view.height * ratio >= view.height + guardY
      ) {
        this.reuses++;
        return { view: old.view, repaint: false };
      }
    }
    const pixels = Math.ceil(view.width * dpr) * Math.ceil(view.height * dpr);
    const factor = Math.max(
      1,
      Math.min(
        2,
        Math.sqrt(this.maxPixels / pixels),
        this.maxSize / (view.width * dpr),
        this.maxSize / (view.height * dpr)
      )
    );
    const marginX = Math.floor((view.width * (factor - 1)) / 2);
    const marginY = Math.floor((view.height * (factor - 1)) / 2);
    const expanded = {
      x: view.x + marginX,
      y: view.y + marginY,
      scale: view.scale,
      width: view.width + 2 * marginX,
      height: view.height + 2 * marginY
    };
    this.frame = { view: expanded, dpr, width: view.width, height: view.height, marginX, marginY };
    this.paints++;
    return { view: expanded, repaint: true };
  }

  needsRefinement(view: View, dpr: number) {
    return !!this.frame && (this.frame.view.scale !== view.scale || this.frame.dpr !== dpr);
  }

  invalidate() {
    this.frame = undefined;
  }

  info() {
    return { ...this.frame, paints: this.paints, reuses: this.reuses, maxPixels: this.maxPixels };
  }
}
