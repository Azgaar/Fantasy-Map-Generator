// Native world adapter. No DOM/UI dependencies: both future ruler and director modes use this.
import { Accounts } from "@/model/economy/accounts";
import { Markets } from "@/model/economy/markets-generator";
import { Output } from "@/model/economy/output";
import { Production } from "@/model/economy/production-generator";
import { Pack } from "@/model/graph/pack-generator";
import { Burgs } from "@/model/political/burgs-generator";
import { Military } from "@/model/political/military-generator";
import { Stability } from "@/model/political/stability";
import { States, type State } from "@/model/political/states-generator";
import { Cultures } from "@/model/society/cultures-generator";
import { Development } from "@/model/society/development-generator";
import { creditTurn, frontier, frontierBrush, nation, random, type Campaign } from "./rules";
import type { Facts } from "./director";

export const livingStates=()=>pack.states.filter(s=>s.i&&!s.removed);
export const towns=(id:number)=>pack.burgs.filter(b=>b?.i&&!b.removed&&b.state===id);
export const isLand=(i:number)=>pack.cells.h[i]>=20;
export const landOwner=(i:number)=>pack.cells.state[i];
export const capitalOf=(s:State)=>pack.burgs[s.capital]?.capital&&pack.burgs[s.capital]?.state===s.i?pack.burgs[s.capital]:towns(s.i).find(b=>b.capital);
export const isMarket=(id:number)=>pack.markets.some(m=>m.centerBurgId===id);
export const claimPreview=(s:State,i:number,n:number)=>frontierBrush(i,n,s.i,j=>pack.cells.c[j],landOwner,isLand);
export const cedeTo=(s:State,i:number)=>isLand(i)&&landOwner(i)===s.i&&i!==pack.burgs[s.capital]?.cell&&i!==s.center?pack.cells.c[i].map(landOwner).find(id=>id&&id!==s.i&&s.diplomacy?.[id]==="Enemy"):undefined;
export const canFound=(s:State,i:number)=>isLand(i)&&!landOwner(i)&&pack.cells.c[i].some(j=>landOwner(j)===s.i);
export function recruitmentOptions(s:State):{name:string;count:number}[]{
  const scale=options.map.units.population.scale;
  const people=((s.rural||0)+(s.urban||0)*options.map.units.population.urbanization.rate)*scale;
  const serving=(s.military??[]).reduce((sum,r)=>sum+Object.entries(r.u).reduce((n,[name,p])=>n+Military.getTroops(p)*(options.map.military.units.find(u=>u.name===name)?.crew||1),0),0);
  const consumed=Accounts.getConsumption(s.i);
  return options.map.military.units.filter(u=>u.type!=="naval").flatMap(u=>{
    const count=Math.min(100,Math.floor((people*.025-serving)/Math.max(1,u.crew)));
    if(count<1||u.goods?.length&&!u.goods.some(g=>(consumed[g]||0)>0))return [];
    const equipped=Math.floor(count*(Military.getEquipped(s.i,{[u.name]:count/scale})[u.name]??0));
    return equipped>0?[{name:u.name,count:equipped}]:[];
  });
}
export function recruitNative(s:State,unit:string,count:number,burgId:number,regiment?:number):void{
  const available=recruitmentOptions(s).find(u=>u.name===unit);
  if(!available||!Number.isInteger(count)||count<1||count>available.count)throw Error("Not enough manpower or equipment");
  const b=pack.burgs[burgId];
  if(!b?.i||b.removed||b.state!==s.i)throw Error("Choose an owned settlement");
  const existing=regiment===undefined?undefined:s.military?.find(r=>r.i===regiment&&!r.n);
  if(regiment!==undefined&&!existing)throw Error("Regiment no longer available");
  const id=existing?.i??Military.add(s.i,b.x,b.y);
  const units=Object.fromEntries(Object.entries(existing?.u??{}).map(([name,p])=>[name,Military.getTroops(p)]));
  units[unit]=(units[unit]||0)+count;
  Military.setUnits(s.i,id,units);
}
export function foundNative(i:number,market=true):number{
  if(!isLand(i)||landOwner(i))throw Error("Choose neutral land");
  const [x,y]=pack.cells.p[i];
  if(!pack.cells.culture[i]){
    const existing=pack.cells.c[i].map(j=>pack.cells.culture[j]).find(id=>id&&pack.cultures[id]&&!pack.cultures[id].removed);
    const culture=existing??Cultures.add(x,y);Cultures.setCells(culture,[i]);
  }
  const id=States.add(x,y);
  const s=pack.states[id];
  if(market&&!isMarket(s.capital))Markets.addMarket(s.capital);
  return id;
}
export function secedeNative(s:State,burgId:number):number{
  const b=pack.burgs[burgId];
  if(!b?.i||b.removed||b.capital||b.state!==s.i)throw Error("Choose a non-capital settlement in this kingdom");
  const oldCapital=capitalOf(s)?.cell;
  const cells=frontier(b.cell,4,j=>pack.cells.c[j],j=>landOwner(j)===s.i&&j!==oldCapital&&isLand(j));
  const id=States.add(b.x,b.y);
  const extra=cells.filter(j=>j!==b.cell);
  if(extra.length)States.setCells(id,extra);
  if(!isMarket(b.i))Markets.addMarket(b.i);
  return id;
}
export function applyLosses(s:State,fraction:number):void{
  for(const r of s.military??[])if(!r.n)Military.setUnits(s.i,r.i,Object.fromEntries(Object.entries(r.u).map(([name,p])=>[name,Math.floor(Military.getTroops(p)*(1-fraction))])));
}
type Sites={frontier:number[];empty:number[];market:number[];develop:number[];rebels:number[];cede:number[]};
const sites=():Sites=>({frontier:[],empty:[],market:[],develop:[],rebels:[],cede:[]});
export type WorldNation={state:State;facts:Facts;sites:Sites};
export function surveyWorld():WorldNation[]{
  const byId=new Map(livingStates().map(s=>[s.i,{state:s,sites:sites()}]));
  for(const i of pack.cells.i){
    if(!isLand(i))continue;
    const owner=landOwner(i);
    if(!owner){
      for(const id of new Set(pack.cells.c[i].map(landOwner)))byId.get(id)?.sites.frontier.push(i);
      continue;
    }
    const entry=byId.get(owner);if(!entry)continue;
    if(!pack.cells.burg[i])entry.sites.empty.push(i);
    if(Development.isPeopled(i)&&Development.ofCell(i)<100)entry.sites.develop.push(i);
    if(cedeTo(entry.state,i))entry.sites.cede.push(i);
  }
  for(const b of pack.burgs)if(b?.i&&!b.removed&&b.state){
    const entry=byId.get(b.state);if(!entry)continue;
    if(!isMarket(b.i))entry.sites.market.push(b.i);
    if(!b.capital)entry.sites.rebels.push(b.i);
  }
  return [...byId.values()].map(({state:s,sites:a})=>{
    const out=Accounts.getOutput(s.i),used=Accounts.getConsumption(s.i);
    const has=(kind:"food"|"construction")=>options.map.goods.some(g=>(g.demandCoverage?.[kind]??0)>0&&((out[g.i]||0)>0||(used[g.i]||0)>0));
    // At very low development food can be subsistence rather than recorded market output.
    const food=has("food")||(s.rural||0)>0;
    const building=has("construction");
    return {state:s,sites:a,facts:{id:s.i,frontier:a.frontier.length,empty:a.empty.length,market:a.market.length,recruit:recruitmentOptions(s).length>0,develop:a.develop.length,rebels:a.rebels.length,cede:a.cede.length,prosperity:Accounts.ofState(s.i)?.prosperity??.4,stability:Stability.get(s.i)?.stability??.5,food,building}};
  });
}
export function rerunEconomy():void{Pack.markChanged();Markets.expand();Production.regenerate();Pack.markChanged();}
type Log=(message:string,ids?:number[])=>void;
const pick=<T>(c:Campaign,a:T[])=>a[Math.floor(random(c)*a.length)];
const scoreSite=(i:number)=>pack.cells.s[i]+(pack.cells.good[i]?15:0)+(pack.cells.r[i]?5:0);
export function simulateYear(c:Campaign,featured:number,log:Log):void{
  const world=surveyWorld();
  const neutral=Array.from(pack.cells.i).filter(i=>isLand(i)&&!landOwner(i)&&pack.cells.culture[i]&&pack.cells.s[i]>0);
  // All countries receive natural population and economic updates; only non-featured countries choose autonomous actions.
  for(const {state:s,facts:f,sites:a} of world){
    if(s.removed||s.i===featured)continue;
    const roll=random(c), n=nation(c,s.i);
    const neighbors=(s.neighbors??[]).map(id=>pack.states[id]).filter(t=>t?.i&&!t.removed);
    const enemies=neighbors.filter(t=>s.diplomacy?.[t.i]==="Enemy");
    const other=pick(c,neighbors);
    try{
      if(enemies.length&&roll<.17){
        const enemy=pick(c,enemies), ours=Military.getPower(s.i), theirs=Military.getPower(enemy.i);
        if(ours>0){
          if(ours>theirs*3&&enemy.cells&&enemy.cells<=4&&random(c)<.22){
            States.merge(s.i,[enemy.i]);log(s.name+" annexed "+enemy.name,[s.i,enemy.i]);continue;
          }
          const cell=pick(c,Array.from(pack.cells.i).filter(i=>landOwner(i)===enemy.i&&cedeTo(enemy,i)===s.i));
          if(cell!==undefined){
            if(random(c)<ours/(ours+theirs*1.2+.01)){applyLosses(s,.06);applyLosses(enemy,.18);States.setCells(s.i,[cell]);log(s.name+" won a frontier battle against "+enemy.name,[s.i,enemy.i]);}
            else{applyLosses(s,.15);applyLosses(enemy,.05);log(s.name+" was repelled by "+enemy.name,[s.i,enemy.i]);}
            continue;
          }
        }
      }
      if(other&&roll<.22){
        const relation=s.diplomacy?.[other.i];
        const next=relation==="Enemy"?"Neutral":relation==="Ally"?"Friendly":relation==="Rival"?"Enemy":relation==="Friendly"?"Ally":f.stability<.45?"Rival":"Friendly";
        States.setRelation(s.i,other.i,next);log(s.name+" and "+other.name+": "+next,[s.i,other.i]);continue;
      }
      if(f.stability<.45&&a.rebels.length&&roll<.30){
        const b=pick(c,a.rebels),id=secedeNative(s,b);nation(c,id);log(pack.burgs[b].name+" broke away from "+s.name,[s.i,id]);continue;
      }
      if(n.gold< -250&&f.stability<.25&&roll<.37){
        const name=s.name;States.remove(s.i);log(name+" collapsed",[s.i]);continue;
      }
      const border=a.frontier.filter(i=>canFound(s,i)).sort((x,y)=>scoreSite(y)-scoreSite(x));
      if(border.length&&roll<.59){
        const cells=claimPreview(s,border[0],1+Math.floor(random(c)*3));if(cells.length){States.setCells(s.i,cells);log(s.name+" expanded by "+cells.length+" cells",[s.i]);continue;}
      }
      if(f.food&&a.empty.length&&roll<.68&&towns(s.i).length<Math.max(2,(s.cells||1)/20)){
        const i=a.empty.filter(i=>landOwner(i)===s.i&&!pack.cells.burg[i]).sort((x,y)=>scoreSite(y)-scoreSite(x))[0];
        if(i!==undefined){const [x,y]=pack.cells.p[i],b=Burgs.add(x,y);log(s.name+" founded "+pack.burgs[b].name,[s.i]);continue;}
      }
      if(f.building&&a.market.length&&roll<.74){
        const b=a.market.find(id=>!isMarket(id)&&pack.burgs[id]?.state===s.i&&!pack.burgs[id].removed);
        if(b!==undefined){Markets.addMarket(b);log(s.name+" opened a market",[s.i]);continue;}
      }
      if(f.recruit&&roll<.85){
        const choice=pick(c,recruitmentOptions(s)),capital=capitalOf(s);
        if(choice&&capital){recruitNative(s,choice.name,choice.count,capital.i);log(s.name+" recruited "+choice.count+" "+choice.name,[s.i]);continue;}
      }
      if(a.develop.length&&roll<.91){
        const i=pick(c,a.develop.filter(i=>landOwner(i)===s.i&&Development.isPeopled(i)));
        if(i!==undefined)Development.setCells(Math.min(100,Development.ofCell(i)+1),[i]);
      }
    }catch(error){console.warn("KingdomOS autonomous action skipped",s.i,error);}
  }
  if(neutral.length&&random(c)<.12){
    const candidates=neutral.filter(i=>!landOwner(i)&&pack.cells.c[i].every(j=>!landOwner(j)));
    const i=pick(c,candidates);
    if(i!==undefined)try{const id=foundNative(i);nation(c,id);log(pack.states[id].name+" emerged independently",[id]);}catch(e){console.warn("Autonomous founding skipped",e);}
  }
  rerunEconomy();
  const rates=new Map<number,number>();
  for(const s of livingStates()){
    creditTurn(c,s.i,s.economy.treasury);
    rates.set(s.i,Math.max(-.02,Math.min(.025,((Accounts.ofState(s.i)?.prosperity??.4)-.35)*.05)));
  }
  for(const i of pack.cells.i)pack.cells.pop[i]*=1+(rates.get(landOwner(i))??0);
  for(const b of pack.burgs)if(b?.i&&!b.removed&&b.state)b.population=(b.population||0)*(1+(rates.get(b.state)??0));
  States.collectStatistics();
}
export function siteInformation(i:number):string{
  if(!isLand(i))return "Water — settlements require land";
  const g=options.map.goods.find(g=>g.i===pack.cells.good[i]);
  const output=Object.entries(Output.ofCell(i)).sort((a,b)=>b[1]-a[1]).slice(0,4).map(([id,qty])=>(options.map.goods.find(g=>g.i===Number(id))?.name??id)+" "+qty.toFixed(1)).join(", ");
  const dev=Development.ofCell(i),people=Math.round(pack.cells.pop[i]*options.map.units.population.scale);
  return "Deposit: "+(g?.name??"none")+" · Rural output: "+(output||"none")+" · Development: "+dev+(dev?" ("+Development.getEra(dev)+")":"")+" · Rural people: "+people+" · "+(pack.cells.r[i]?"River access":"No river")+" · "+(pack.cells.t[i]===1?"Coastal":"Inland");
}
