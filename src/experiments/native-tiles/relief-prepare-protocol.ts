import type { ReliefSprite } from "./relief-worker-protocol";

export interface PreparationRequest {
  type: "prepare";
  id: number;
  symbols: string[];
  sprites: ReliefSprite[];
}

export interface PreparedRelief {
  type: "prepared";
  id: number;
  base: number;
  count: number;
  first: number;
  replace: boolean;
  values: Float32Array<ArrayBuffer>;
  workerMs: number;
}

export type PreparationReply = PreparedRelief | { type: "error"; message: string };
