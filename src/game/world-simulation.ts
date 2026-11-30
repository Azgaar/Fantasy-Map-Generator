// Native world adapter. No DOM/UI dependencies: both future ruler and director modes use this.
import { Accounts } from "@/model/economy/accounts";
import { Markets } from "@/model/economy/markets-generator";
import { Routes } from "@/model/economy/routes-generator";
import { Output } from "@/model/economy/output";
import { Production } from "@/model/economy/production-generator";
import { Pack } from "@/model/graph/pack-generator";
import { Burgs } from "@/model/political/burgs-generator";
import { Military } from "@/model/political/military-generator";
import { Stability } from "@/model/political/stability";
import { States, type State } from "@/model/political/states-generator";
import { Cultures } from "@/model/society/cultures-generator";
import { Development } from "@/model/society/development-generator";
import { creditTurn, frontier, frontierBrush, nation, random, type Campaign, type TurnBaseline, type TaskKind } from "./rules";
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

/** Use graph distance, rural suitability and resource access rather than a fixed pixel radius. */
export function settlementSite(id:number,i:number):boolean{
  if(!isLand(i)||landOwner(i)!==id||pack.cells.burg[i])return false;
  if(pack.cells.pop[i]<=0&&pack.cells.s[i]<=0&&!pack.cells.good[i])return false;
  if(pack.cells.c[i].some(j=>pack.cells.burg[j]))return false;
  return true;
}
export function settlementScore(i:number):number{
  return pack.cells.s[i]+Math.sqrt(Math.max(0,pack.cells.pop[i]))*3+(pack.cells.good[i]?18:0)+(pack.cells.r[i]?8:0)+(pack.cells.t[i]===1?5:0);
}
export function expansionSize(s:State):number{
  const people=Math.max(0,(s.rural||0)+(s.urban||0)*options.map.units.population.urbanization.rate)*options.map.units.population.scale;
  return Math.max(1,Math.min(15,Math.round(3+Math.sqrt(people)/30+((s.cells??0)<10?3:0))));
}
export function stateTrails(id:number){
  return pack.routes.filter(r=>r.group==="trails"&&r.points.length>1&&r.points.every(p=>landOwner(p[2])===id));
}
export function roadAt(id:number,i:number){
  return stateTrails(id).find(r=>r.points.some(p=>p[2]===i));
}
export function investRoad(c:Campaign,s:State,routeId:number):void{
  const r=stateTrails(s.i).find(r=>r.i===routeId);
  if(!r)throw Error("Choose an existing trail within this kingdom");
  const n=nation(c,s.i),cost=40;
  if(n.gold<cost)throw Error("Road investment requires 40 gold");
  Routes.setGroup(r.i,"roads");n.gold-=cost;
}
/** Connect isolated burgs without regenerating or replacing existing routes. */
export function connectSettlements(log?:(message:string,ids?:number[])=>void):void{
  for(const s of livingStates()){
    const bs=towns(s.i);
    if(bs.length<2)continue;
    for(const b of bs){
      if(Routes.isConnected(b.cell))continue;
      const candidates=bs.filter(t=>t.i!==b.i&&t.feature===b.feature).sort((a,z)=>Math.hypot(a.x-b.x,a.y-b.y)-Math.hypot(z.x-b.x,z.y-b.y));
      if(!candidates.length)continue;
      try{
        if(!Routes.connect(b.cell))Routes.add(b.i,candidates[0].i,"trails");
        log?.("A trail connected "+b.name+" to the transport network",[s.i]);
      }catch(error){console.warn("No valid land trail for "+b.name,error);}
    }
  }
}
export function snapshot(state:number):TurnBaseline{
  const s=pack.states[state], land=Array.from(pack.cells.i).filter(i=>landOwner(i)===state);
  return {state,land,burgs:towns(state).map(b=>b.i),markets:pack.markets.filter(m=>pack.burgs[m.centerBurgId]?.state===state).map(m=>m.i),
    roads:pack.routes.filter(r=>r.group==="roads"&&r.points.every(p=>landOwner(p[2])===state)).map(r=>r.i),
    development:Object.fromEntries(land.map(i=>[i,Development.ofCell(i)])),troops:(s?.military??[]).reduce((n,r)=>n+Military.getTroops(r.a),0),
    nations:livingStates().map(s=>s.i),neighbors:s?.neighbors??[]};
}
export function measuredProgress(base:TurnBaseline,kind:TaskKind):number{
  const now=snapshot(base.state), before=new Set(base.land);
  switch(kind){
    case "expand":return now.land.filter(i=>!before.has(i)).length;
    case "settle":return now.burgs.filter(i=>!base.burgs.includes(i)).length;
    case "market":return now.markets.filter(i=>!base.markets.includes(i)).length;
    case "road":return now.roads.filter(i=>!base.roads.includes(i)).length;
    case "recruit":return Math.max(0,now.troops-base.troops)>0?1:0;
    case "develop":return Object.entries(base.development).some(([i,v])=>landOwner(Number(i))===base.state&&Development.ofCell(Number(i))>v)?1:0;
    case "secede":return livingStates().filter(s=>!base.nations.includes(s.i)&&base.burgs.includes(s.capital)).length;
    case "cede":return base.land.filter(i=>landOwner(i)!==base.state&&landOwner(i)>0&&pack.states[base.state]?.diplomacy?.[landOwner(i)]==="Enemy").length;
    case "found":return livingStates().filter(s=>!base.nations.includes(s.i)&&!before.has(s.center)&&pack.cells.c[s.center].some(j=>landOwner(j)===base.state)).length;
  }
}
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
    if(settlementSite(owner,i))entry.sites.empty.push(i);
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
    return {state:s,sites:a,facts:{id:s.i,frontier:a.frontier.length,empty:(s.cells??0)>=Math.max(10,towns(s.i).length*8)?a.empty.length:0,land:s.cells??0,expansion:expansionSize(s),roads:stateTrails(s.i).length,market:a.market.length,recruit:recruitmentOptions(s).length>0,develop:a.develop.length,rebels:a.rebels.length,cede:a.cede.length,prosperity:Accounts.ofState(s.i)?.prosperity??.4,stability:Stability.get(s.i)?.stability??.5,food,building}};
  });
}
export function rerunEconomy():void{Pack.markChanged();Markets.expand();Production.regenerate();Pack.markChanged();}
type Log=(message:string,ids?:number[])=>void;
const pick=<T>(c:Campaign,a:T[])=>a[Math.floor(random(c)*a.length)];
const scoreSite=settlementScore;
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
      if(border.length&&roll<((s.cells??0)<10?.82:.48+f.prosperity*.20)){
        const cells=claimPreview(s,border[0],1+Math.floor(random(c)*expansionSize(s)));if(cells.length){States.setCells(s.i,cells);log(s.name+" expanded by "+cells.length+" cells",[s.i]);continue;}
      }
      if(f.food&&f.empty&&roll<.74){
        const i=a.empty.filter(i=>settlementSite(s.i,i)).sort((x,y)=>scoreSite(y)-scoreSite(x))[0];
        if(i!==undefined){const [x,y]=pack.cells.p[i],b=Burgs.add(x,y);log(s.name+" founded "+pack.burgs[b].name,[s.i]);continue;}
      }
      if(f.building&&a.market.length&&roll<.74){
        const b=a.market.find(id=>!isMarket(id)&&pack.burgs[id]?.state===s.i&&!pack.burgs[id].removed);
        if(b!==undefined){Markets.addMarket(b);log(s.name+" opened a market",[s.i]);continue;}
      }
      if(f.building&&f.roads&&n.gold>=40&&roll<.79){const road=stateTrails(s.i)[0];if(road){investRoad(c,s,road.i);log(s.name+" invested in a road",[s.i]);continue;}}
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
  connectSettlements(log);
  States.collectStatistics();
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
  return "Deposit: "+(g?.name??"none")+" · Rural output: "+(output||"none")+" · Development: "+dev+(dev?" ("+Development.getEra(dev)+")":"")+" · Rural people: "+people+" · "+(pack.cells.r[i]?"River access":"No river")+" · "+(pack.cells.t[i]===1?"Coastal":"Inland")+" · Settlement suitability: "+Math.round(settlementScore(i));
}
