import type { KoppenClass } from "@/data/koppen";

export type BurgGroup = {
  name: string;
  order: number;
  active?: boolean;
  isDefault?: boolean;
  removed?: boolean;
  min?: number;
  max?: number;
  percentile?: number;
  features?: Record<string, boolean>;
  koppen?: KoppenClass[]; // the climates it is found in
  states?: number[];
  cultures?: number[];
  religions?: number[];
  preview?: string;
  previewStyle?: string;
};
