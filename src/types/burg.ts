import type { CultureType } from "@/data/culture-types";
import type { Label } from "@/model/annotations/labels-generator";
import type { BurgProduction } from "./economy";
import type { Emblem } from "./emblems";
import type { Meaning } from "./names";

export interface Burg {
  cell: number;
  x: number;
  y: number;
  i: number;
  state?: number;
  culture?: number;
  name?: string;
  meaning?: Meaning; // what the name says, kept apart from the name itself
  feature?: number;
  capital?: number;
  lock?: boolean;
  port?: number;
  removed?: boolean;
  population?: number;
  type?: CultureType;
  coa?: Emblem;
  citadel?: number;
  plaza?: number;
  walls?: number;
  shanty?: number;
  temple?: number;
  group?: string;
  link?: string;
  MFCG?: string;
  production?: BurgProduction; // units of each good made in the last production run
  product?: number; // gross product from the last production run
  treasury?: number; // cash balance from the last economy run
  adjustments?: { name: string; value: number }[]; // income a day besides trade; negative for debts or upkeep. The user's, kept on regeneration
  pollTaxPaid?: number; // poll tax paid to its state in the last economy run
  label?: Label;
  note?: string;
  tags?: string[];
}
