/** The time a frame has for new letters. What it does not allow is left for a next frame */
export class FrameBudget {
  isShort = false;
  private readonly deadline: number;

  constructor(ms: number) {
    this.deadline = performance.now() + ms;
  }

  allows(): boolean {
    if (performance.now() > this.deadline) this.isShort = true;
    return !this.isShort;
  }
}
