import type { PreparationReply, PreparationRequest, PreparedRelief } from "./relief-prepare-protocol";
import type { ReliefSprite } from "./relief-worker-protocol";

type Job = {
  request: PreparationRequest;
  resolve: (value: PreparedRelief | undefined) => void;
  reject: (error: Error) => void;
};

export class ReliefPreparation {
  private readonly worker = new Worker(new URL("./relief-prepare.worker.ts", import.meta.url), { type: "module" });
  private current?: Job;
  private queued?: Job;
  private timer?: ReturnType<typeof setTimeout>;
  private closed = false;
  private revision = 0;
  private requested = 0;
  private workerMs = 0;

  constructor() {
    this.worker.onmessage = ({ data }: MessageEvent<PreparationReply>) => {
      if (this.closed) return;
      if (data.type === "error") return this.fail(new Error(data.message));
      const job = this.current;
      if (!job || data.id !== job.request.id || data.base !== this.revision)
        return this.fail(new Error("Relief preparation revision mismatch"));
      clearTimeout(this.timer);
      this.current = undefined;
      this.workerMs += data.workerMs;
      if (data.id === this.requested) {
        this.worker.postMessage({ type: "commit", id: data.id });
        this.revision = data.id;
        job.resolve(data);
      } else job.resolve(undefined);
      if (this.queued) {
        const next = this.queued;
        this.queued = undefined;
        this.send(next);
      }
    };
    this.worker.onerror = event => {
      event.preventDefault();
      this.fail(new Error(event.message || "Relief preparation failed"));
    };
    this.worker.onmessageerror = () => this.fail(new Error("Relief preparation message failed"));
  }

  prepare(sprites: ReliefSprite[], symbols: string[]) {
    return new Promise<PreparedRelief | undefined>((resolve, reject) => {
      if (this.closed) return reject(new Error("Relief preparation stopped"));
      const job: Job = { request: { type: "prepare", id: ++this.requested, sprites, symbols }, resolve, reject };
      if (this.current) {
        this.queued?.resolve(undefined);
        this.queued = job;
      } else this.send(job);
    });
  }

  private send(job: Job) {
    this.current = job;
    this.timer = setTimeout(() => this.fail(new Error("Relief preparation timed out")), 30_000);
    try {
      this.worker.postMessage(job.request);
    } catch (error) {
      this.fail(new Error(String(error)));
    }
  }

  private fail(error: Error) {
    this.current?.reject(error);
    this.queued?.reject(error);
    this.destroy();
  }

  info() {
    return {
      requested: this.requested,
      applied: this.revision,
      pending: !!this.current || !!this.queued,
      workerMs: this.workerMs
    };
  }

  destroy() {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.timer);
    this.current?.resolve(undefined);
    this.queued?.resolve(undefined);
    this.current = this.queued = undefined;
    this.worker.terminate();
  }
}
