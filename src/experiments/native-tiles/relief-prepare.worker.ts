import type { PreparationReply, PreparationRequest } from "./relief-prepare-protocol";
import { changedRange, packSprites } from "./relief-worker-protocol";

let committed = new Float32Array(0);
let candidate = new Float32Array(0);
let revision = 0;
let candidateId = 0;

globalThis.onmessage = ({ data }: MessageEvent<PreparationRequest | { type: "commit"; id: number }>) => {
  try {
    if (data.type === "commit") {
      if (data.id !== candidateId) throw new Error("Relief preparation commit mismatch");
      committed = candidate;
      revision = data.id;
      return;
    }
    const start = performance.now();
    candidate = packSprites(data.sprites, new Map(data.symbols.map((id, index) => [id, index])));
    candidateId = data.id;
    const range = changedRange(committed, candidate);
    const values = range.end > range.first ? candidate.slice(range.first, range.end) : new Float32Array(0);
    const reply: PreparationReply = {
      type: "prepared",
      id: data.id,
      base: revision,
      count: candidate.length,
      first: range.first,
      replace: range.replace,
      values,
      workerMs: performance.now() - start
    };
    postMessage(reply, { transfer: [values.buffer] });
  } catch (error) {
    const reply: PreparationReply = { type: "error", message: String(error) };
    postMessage(reply);
  }
};
