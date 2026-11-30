import { describe, expect, it } from "vitest";
import { advanceClock, canPay, creditTurn, frontier, frontierBrush, nation, newCampaign, pay, price } from "./rules";
describe("KingdomOS campaign rules", () => {
  it("drafts three distinct deterministic cards", () => {
    const a = newCampaign(0, "world"), b = newCampaign(0, "world");
    expect(a.hand).toEqual(b.hand); expect(new Set(a.hand).size).toBe(3);
    advanceClock(a); advanceClock(b); expect(a.hand).toEqual(b.hand); expect(a.year).toBe(5);
  });
  it("charges only persistent gold and limits actions", () => {
    const c = newCampaign(0, "world"), n = nation(c, 1);
    const cost = price(c, "expand");
    for (let i = 0; i < 3; i++) pay(c, 1, "expand");
    expect(n.gold).toBe(500 - cost * 3); expect(canPay(c, 1, "expand")).toBe(false);
    expect(() => pay(c, 1, "expand")).toThrow();
    creditTurn(c, 1, 1000); expect(n.ap).toBe(3); expect(n.gold).toBe(600 - cost * 3);
    expect(nation(c, 2).gold).toBe(500);
  });
  it("never jumps across ineligible cells", () => {
    const edges = [[1], [0, 2], [1, 3], [2]];
    expect(frontier(0, 4, i => edges[i], i => i !== 1)).toEqual([0]);
    expect(frontier(1, 2, i => edges[i], () => true)).toEqual([1, 0]);
  });
});

describe("frontier brush",()=>{
  const edges=[[1],[0,2,3],[1,4],[1],[2]],owners=[1,0,0,2,0];
  const brush=(seed:number,limit=12)=>frontierBrush(seed,limit,1,i=>edges[i],i=>owners[i],i=>i!==4);
  it("accepts both sides of frontier",()=>{expect(brush(0)).toEqual([1,2]);expect(brush(1)).toEqual([1,2]);});
  it("rejects remote, rival and water cells",()=>{expect(brush(2)).toEqual([]);expect(brush(3)).toEqual([]);expect(brush(4)).toEqual([]);});
  it("supports precise placement",()=>expect(brush(0,1)).toEqual([1]));
});
