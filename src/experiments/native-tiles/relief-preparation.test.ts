import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReliefPreparation } from "./relief-preparation";
import type { PreparationReply, PreparationRequest, PreparedRelief } from "./relief-prepare-protocol";

class TestWorker {
  static instance: TestWorker;
  onmessage?: (event: MessageEvent<PreparationReply>) => void;
  onerror?: (event: ErrorEvent) => void;
  onmessageerror?: () => void;
  postMessage = vi.fn<(message: PreparationRequest | { type: "commit"; id: number }) => void>();
  terminate = vi.fn();
  constructor() {
    TestWorker.instance = this;
  }
  reply(id: number, base: number) {
    const data: PreparedRelief = {
      type: "prepared",
      id,
      base,
      count: 4,
      first: 0,
      replace: true,
      values: new Float32Array([1, 2, 3, 0]),
      workerMs: 2
    };
    this.onmessage?.({ data } as MessageEvent<PreparationReply>);
  }
}

beforeEach(() => {
  vi.stubGlobal("Worker", TestWorker);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
const sprites = [{ x: 1, y: 2, s: 3, symbol: "mount" }];

describe("relief preparation handoff", () => {
  it("commits only accepted data and coalesces superseded jobs against the last accepted revision", async () => {
    const preparation = new ReliefPreparation();
    const worker = TestWorker.instance;
    const first = preparation.prepare(sprites, ["mount"]);
    worker.reply(1, 0);
    expect((await first)?.id).toBe(1);
    const obsolete = preparation.prepare(sprites, ["mount"]);
    const queued = preparation.prepare(sprites, ["mount"]);
    const latest = preparation.prepare(sprites, ["mount"]);
    expect(await queued).toBeUndefined();
    worker.reply(2, 1);
    expect(await obsolete).toBeUndefined();
    expect(worker.postMessage.mock.calls.map(([message]) => [message.type, message.id])).toEqual([
      ["prepare", 1],
      ["commit", 1],
      ["prepare", 2],
      ["prepare", 4]
    ]);
    worker.reply(4, 1);
    expect((await latest)?.id).toBe(4);
    expect(preparation.info()).toMatchObject({ requested: 4, applied: 4, pending: false });
    preparation.destroy();
  });

  it("settles active and queued jobs on destruction and ignores late replies", async () => {
    const preparation = new ReliefPreparation();
    const worker = TestWorker.instance;
    const first = preparation.prepare(sprites, ["mount"]);
    const second = preparation.prepare(sprites, ["mount"]);
    preparation.destroy();
    worker.reply(1, 0);
    expect(await first).toBeUndefined();
    expect(await second).toBeUndefined();
    expect(worker.terminate).toHaveBeenCalledTimes(1);
    expect(worker.postMessage).toHaveBeenCalledTimes(1);
  });

  it("rejects a delta against the wrong base revision", async () => {
    const preparation = new ReliefPreparation();
    const result = preparation.prepare(sprites, ["mount"]);
    const rejected = expect(result).rejects.toThrow("revision mismatch");
    TestWorker.instance.reply(1, 99);
    await rejected;
    expect(TestWorker.instance.terminate).toHaveBeenCalledTimes(1);
  });

  it("terminates a worker that does not answer", async () => {
    vi.useFakeTimers();
    const preparation = new ReliefPreparation();
    const result = preparation.prepare(sprites, ["mount"]);
    const rejected = expect(result).rejects.toThrow("timed out");
    await vi.advanceTimersByTimeAsync(30_000);
    await rejected;
    expect(TestWorker.instance.terminate).toHaveBeenCalledTimes(1);
  });
});
