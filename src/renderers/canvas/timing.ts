// When a canvas is drawn besides the frames of the camera, and who hears of it

/** Work for the next frame, done once however many times it is asked for until then */
export class FrameTask {
  private id = 0;

  constructor(private readonly run: () => void) {}

  request(): void {
    this.id ||= requestAnimationFrame(() => {
      this.id = 0;
      this.run();
    });
  }

  cancel(): void {
    if (this.id) cancelAnimationFrame(this.id);
    this.id = 0;
  }
}

/** Work for when the map is at rest: every request puts it off again */
export class RestTask {
  private id = 0;

  constructor(
    private readonly run: () => void,
    private readonly delay: number // ms
  ) {}

  get isPending(): boolean {
    return this.id !== 0;
  }

  request(delay = this.delay): void {
    this.cancel();
    this.id = window.setTimeout(() => {
      this.id = 0;
      this.run();
    }, delay);
  }

  cancel(): void {
    window.clearTimeout(this.id);
    this.id = 0;
  }
}

const DRAWN = "drawn";

/** Say that a canvas shows something new, not only the same from another place */
export function announceDrawn(canvas: HTMLCanvasElement): void {
  canvas.dispatchEvent(new Event(DRAWN));
}

export function onDrawn(canvas: HTMLCanvasElement, listener: () => void): () => void {
  canvas.addEventListener(DRAWN, listener);
  return () => canvas.removeEventListener(DRAWN, listener);
}
