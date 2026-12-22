import { sum } from "d3";
import { getUnitPower } from "./military-units";
import { levies, } from "./states-generator";

export interface Regiment {
  i: number;
  t: number; // total troops
  name: string;
  a: number; // regiment army, in population points
  s: number; // separate flag (for fleets)
  cell: number;
  x: number;
  y: number;
  bx: number; // base x (for movement)
  by: number; // base y (for movement)
  u: Record<string, number>; // units composition, in population points
  n: number; // naval unit flag
  type: string; // unit type
  icon: string;
  children?: Regiment[]; // merged regiments
  state: number;
  angle?: number;
  px?: number; // battle-screen: position before being moved into a battle, restored afterward
  py?: number;
  note?: string;
  hidden?: boolean;
  tags?: string[];
}

export const UPKEEP_COST = 20; // military spending a day that keeps troops of power 1, a population point's worth

// Read legacy army records for existing maps.
class MilitaryModule {
  getUpkeep(stateId: number): number {
    const state = pack.states[stateId];
    if (!state || !levies(state) || !pack.deals?.length) return 1;
    const need = this.getUpkeepNeed(stateId);
    return need ? Math.min(1, state.economy.spent.military / need) : 1;
  }

  /** The military spending a day that keeps a state's forces in full */
  getUpkeepNeed(stateId: number): number {
    return this.getNominalPower(stateId) * UPKEEP_COST;
  }

  private getNominalPower(stateId: number): number {
    return sum(pack.states[stateId]?.military ?? [], regiment => this.getTroopsPower(regiment));
  }

  private getTroopsPower(regiment: Regiment): number {
    return sum(options.map.military.units, unit => (regiment.u[unit.name] || 0) * getUnitPower(unit));
  }

}
export const Military = new MilitaryModule();
