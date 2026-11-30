import { regeneratePrompt } from "@/app/lifecycle";
import { pickMapFile } from "@/app/chrome/io-panes";
import { openTab } from "@/app/chrome/options-panel";
import { MAP_COMMANDS } from "@/app/map-commands";
import { zoomTo } from "@/ui/map/zoom";
import { tip } from "@/ui/tooltips";
import { escapeHtml } from "@/utils/string-utils";
import { Accounts } from "@/model/economy/accounts";
import { Markets } from "@/model/economy/markets-generator";
import { Routes } from "@/model/economy/routes-generator";
import { Pack } from "@/model/graph/pack-generator";
import { Burgs } from "@/model/political/burgs-generator";
import { Military } from "@/model/political/military-generator";
import { States, type State } from "@/model/political/states-generator";
import { Development } from "@/model/society/development-generator";
import { Events } from "@/model/story/events";
import { Layers } from "@/renderers/layers";
import { Load } from "@/services/io/load";
import { Save } from "@/services/io/save";
import { advanceClock, frontier, nation, newCampaign, type Campaign, type HistoricalTask, type TaskKind } from "./rules";
import { canConclude, createOpportunity, director, pendingTask, progressTask, reconcileProgress, selectFeatured } from "./director";
import { applyLosses, capitalOf, canFound, cedeTo, claimPreview, foundNative, isLand, isMarket, landOwner, livingStates, recruitNative, recruitmentOptions, rerunEconomy, secedeNative, simulateYear, siteInformation, surveyWorld, towns, settlementSite, connectSettlements, snapshot, measuredProgress, roadAt, investRoad } from "./world-simulation";
import "./kingdomos.css";

type SaveFile = { format: "kingdomos-campaign"; world: string; campaign: Campaign };
type Tool = "inspect" | "found" | "paint" | "settle" | "market" | "develop" | "recruit" | "secede" | "cede" | "road";
const tools: Record<TaskKind,Tool> = {expand:"paint",settle:"settle",market:"market",develop:"develop",recruit:"recruit",secede:"secede",cede:"cede",found:"found",road:"road"};
const labels: Record<Tool,string>={inspect:"Inspect / pan",found:"Found nation",paint:"Paint territory",settle:"Place settlement",market:"Establish market",develop:"Develop region",recruit:"Raise troops",secede:"Lead a rebellion",cede:"Surrender territory",road:"Upgrade road"};
const glyph:Record<Tool,string>={inspect:"⌖",found:"⚑",paint:"▧",settle:"⌂",market:"▤",develop:"↗",recruit:"⚔",secede:"⚐",cede:"↙",road:"⇄"};
const instructions:Record<Tool,string>={inspect:"Click land to inspect it; drag to pan and scroll to zoom.",found:"Click neutral land to establish a capital.",paint:"Hover along your frontier, then click to claim the green cells.",settle:"Hover empty land within the kingdom to compare sites, then click to found a settlement.",market:"Click an owned settlement without a market.",develop:"Click a populated cell to improve its development.",recruit:"Choose troop type and quantity, then click an owned settlement.",secede:"Click a non-capital settlement to establish a breakaway nation.",cede:"Click land bordering an enemy to transfer it to that enemy.",road:"Click a trail inside the kingdom to invest 40 gold in a developed road."};
let campaign:Campaign|null=null,pending:SaveFile|null=null,pendingTimer:ReturnType<typeof setTimeout>|undefined;
let panel:HTMLElement,selectedCell=-1,hoverCell=-1,brush=3,tool:Tool="inspect",status="",busy=false,mapReady=false,collapsed=false,showIntel=false;
let nationName="",capitalName="",burgName="",unit="",count=10,regiment=-1;
let inspected=0, eventsCollapsed=false, reportOpen=false, statsOpen=false;
const statOptions=["year","turn","kingdom","nations","burgs","population","treasury"] as const;
type Stat=typeof statOptions[number];
let stats:Stat[]=["year","turn","kingdom","nations"];
try{const stored=JSON.parse(localStorage.getItem("kingdomos-stats")??"null");if(Array.isArray(stored))stats=stored.filter((x):x is Stat=>statOptions.includes(x));}catch{}
const inSetup=()=>campaign?.phase==="setup";
const free=()=>inSetup();
const requireGame=()=>{if(!campaign)throw Error("Start a campaign first");return campaign;};
const current=()=>campaign&&pack.states[campaign.active]?.i&&!pack.states[campaign.active].removed?pack.states[campaign.active]:null;
const requireState=()=>{const s=current();if(!s)throw Error("Select a nation first");return s;};
const taskFor=(t:Tool)=>campaign&&!free()?pendingTask(campaign,(Object.keys(tools) as TaskKind[]).find(k=>tools[k]===t) as TaskKind):undefined;
const allowed=(t:Tool)=>t==="inspect"||!!free()||!!taskFor(t);
const nfmt=(n:number)=>Math.round(n).toLocaleString();
function record(message:string,ids:number[]=[]):void{
  const c=requireGame();c.log.unshift("Year "+c.year+" — "+message);c.log=c.log.slice(0,300);
  try{Events.add({type:"custom",name:message,start:String(c.year),end:String(c.year),states:ids});}catch(error){console.warn("Native chronicle entry failed",error);}
}
function redraw():void{
  Pack.markChanged();Layers.draw("states","borders","provinces","burgIcons","labels","emblems","cultures","religions","military","routes","goods","markets","trade","population");
}
function safe(fn:()=>void):void{
  if(busy||!mapReady)return;
  if(options.map.viewOnly||options.app.mode){status="Finish the native editor or load an editable map first.";render();return;}
  try{status="";fn();}catch(e){status=e instanceof Error?e.message:String(e);console.warn("KingdomOS action",e);}render();
}
function focus(s:State,regional=false):void{
  const b=capitalOf(s);if(!b)throw Error("No capital exists for "+s.name);
  // The state's pole / currently selected cell is not the capital's actual position.
  if(!regional){zoomTo(b.x,b.y,6,0);return;}
  let extent=0;for(const i of pack.cells.i)if(landOwner(i)===s.i){const [x,y]=pack.cells.p[i];extent=Math.max(extent,Math.abs(x-b.x),Math.abs(y-b.y));}
  const scale=Math.max(1,Math.min(4,Math.min(innerWidth,innerHeight)*.28/Math.max(1,extent)));
  zoomTo(b.x,b.y,scale,0);
}
function start(reset:boolean):void{
  if(reset){
    if(!window.confirm("Remove existing states, burgs, routes, markets and events? Terrain, deposits, cultures and rural people remain. Export a backup first."))return;
    for(const s of livingStates())States.remove(s.i);
    for(const m of [...pack.markets])Markets.removeMarket(m.i);
    for(const b of pack.burgs)if(b?.i&&!b.removed)Burgs.remove(b.i);
    if(pack.routes.length)Routes.remove(...pack.routes.map(r=>r.i));
    pack.events=[];Events.reload();States.collectStatistics();
    for(const i of pack.cells.i)if(isLand(i))Development.setCells(3,[i]);
    options.map.lore.calendar.year=0;
  }
  campaign=newCampaign(options.map.lore.calendar.year,options.map.seed);campaign.phase="setup";
  for(const s of livingStates())nation(campaign,s.i);
  campaign.active=livingStates()[0]?.i??0;selectedCell=-1;inspected=0;brush=3;tool=campaign.active?"inspect":"found";
  Layers.hide("cultures","religions","goods","markets","trade","military","provinces");Layers.show("states","borders","burgIcons","labels");
  redraw();status="Choose a capital and shape your starting world.";
}
function nextOpportunity():void{
  const c=requireGame(),d=director(c),f=selectFeatured(c,surveyWorld().map(v=>v.facts));
  d.opportunity=f?createOpportunity(c,f):null;c.active=f?.id??0;c.crisis=null;inspected=c.active;
  d.baseline=f?snapshot(f.id):undefined;d.legacyCredit=false;
  d.regional=undefined;d.regionalResolved=false;
  const nearby=f?(pack.states[f.id].neighbors??[]).filter(id=>id&&pack.states[id]&&!pack.states[id].removed&&["Neutral","Suspicion","Rival","Friendly"].includes(pack.states[f.id].diplomacy?.[id]??"Neutral")):[];
  if(f&&nearby.length&&c.turn%7===0)d.regional=nearby[0];
  selectedCell=-1;hoverCell=-1;tool="inspect";unit="";regiment=-1;drawSelection();drawPreview();
  if(f)focus(pack.states[f.id],true);
}
function finishSetup():void{
  const c=requireGame();if(!livingStates().length)throw Error("Found at least one nation first");
  for(const s of livingStates())if(!isMarket(s.capital))Markets.addMarket(s.capital);
  connectSettlements();rerunEconomy();c.phase="play";nextOpportunity();redraw();
  status="History begins. Each year features a different kingdom and its opportunities.";
}
function reconcile():void{
  if(!campaign||inSetup()||options.app.mode)return;
  const d=director(campaign),o=d.opportunity;
  if(!o)return;
  if(!d.baseline||d.baseline.state!==o.state){d.baseline=snapshot(o.state);d.legacyCredit=true;return;}
  const now=snapshot(o.state);
  for(const t of o.tasks){
    // Old campaign saves preserve already earned progress; current saves measure live native changes.
    const amount=measuredProgress(d.baseline,t.kind,now);
    reconcileProgress(t,d.legacyCredit?Math.max(t.done,amount):amount);
  }
}
function resolveMandatory():void{
  const c=requireGame(),o=director(c).opportunity;
  if(!o)return;
  const state=pack.states[o.state];
  for(const t of o.tasks){
    if(t.done>=t.min)continue;
    if(!state?.i||state.removed){record("Historical event lapsed: the featured kingdom no longer exists");continue;}
    try{
      if(t.kind==="secede"){
        const b=towns(state.i).filter(b=>!b.capital).sort((a,b)=>(b.population??0)-(a.population??0))[0];
        if(b){const id=secedeNative(state,b.i);nation(c,id);record(pack.states[id].name+" declared independence without player intervention",[state.i,id]);t.done=t.min;}
      }else if(t.kind==="cede"){
        const i=Array.from(pack.cells.i).find(i=>cedeTo(state,i)!==undefined),enemy=i===undefined?undefined:cedeTo(state,i);
        if(i!==undefined&&enemy){States.setCells(enemy,[i]);applyLosses(state,.15);record(state.name+" lost a frontier cell without player intervention",[state.i,enemy]);t.done=t.min;}
      }
      if(t.done<t.min)record("Historical event lapsed: no valid target remained for "+labels[tools[t.kind]],[state.i]);
    }catch(e){record("Historical event could not resolve: "+String(e),[state.i]);}
  }
}
function worldPeople():number{
  const {scale,urbanization}=options.map.units.population;
  return (pack.cells.pop.reduce((sum,p)=>sum+p,0)+pack.burgs.filter(b=>b?.i&&!b.removed).reduce((sum,b)=>sum+(b.population??0)*urbanization.rate,0))*scale;
}
function advance():void{
  const c=requireGame(),d=director(c);
  if(inSetup())throw Error("Finish world setup first");
  // Do not regenerate geography, states, settlements or military. Use the edited pack as truth.
  Pack.markChanged();States.collectStatistics();States.findNeighbors();
  reconcile();
  const featured=d.opportunity?.state??0,featuredName=pack.states[featured]?.name??"No featured kingdom";
  const entries:string[]=[];
  if(d.opportunity)for(const t of d.opportunity.tasks)if(t.done)entries.push(labels[tools[t.kind]]+": "+t.done+"/"+t.max);
  if(d.opportunity?.tasks.some(t=>t.done>0))d.completed++;
  const log=(message:string,ids:number[]=[])=>{entries.push(message);record(message,ids);};
  const before=c.log[0];
  resolveMandatory();
  const offset=before?c.log.indexOf(before):c.log.length;
  entries.push(...c.log.slice(0,offset<0?0:offset).reverse());
  connectSettlements(log);
  rerunEconomy(); // Fresh resource facts for autonomous actions, including native edits.
  simulateYear(c,featured,log);
  d.report={year:c.year,featured:featuredName,entries,states:livingStates().length,burgs:pack.burgs.filter(b=>b?.i&&!b.removed).length,people:Math.round(worldPeople())};
  advanceClock(c);options.map.lore.calendar.year=c.year;
  nextOpportunity();redraw();status="One year passed. Native edits and autonomous developments included.";
}
function chooseTool(next:Tool):void{
  if(!allowed(next))throw Error("This action is not part of the current opportunity. Use the native Azgaar editor for unrestricted worldbuilding.");
  tool=next;hoverCell=-1;drawPreview();drawSelection();
  if(next==="paint"||next==="cede")Layers.show("states","borders");
  if(["settle","market","recruit","secede"].includes(next))Layers.show("burgIcons","labels");
}
function previewCells(i:number):number[]{
  if(i<0||!campaign||!isLand(i)||!allowed(tool))return [];
  const s=current(),t=taskFor(tool);
  if(tool==="found")return !landOwner(i)&&(free()||s&&canFound(s,i))?[i]:[];
  if(!s)return [];
  const owned=landOwner(i)===s.i,b=pack.burgs[pack.cells.burg[i]];
  if(tool==="paint")return claimPreview(s,i,Math.min(brush,t?t.max-t.done:brush));
  if(tool==="settle")return owned&&settlementSite(s.i,i)&&(s.cells??0)>=Math.max(10,towns(s.i).length*8)?[i]:[];
  if(tool==="road")return owned&&roadAt(s.i,i)?[i]:[];
  if(tool==="market")return owned&&b?.i&&!isMarket(b.i)?[i]:[];
  if(tool==="develop")return owned&&Development.isPeopled(i)&&Development.ofCell(i)<100?[i]:[];
  if(tool==="recruit")return owned&&b?.i?[i]:[];
  if(tool==="secede")return owned&&b?.i&&!b.capital?[i]:[];
  if(tool==="cede")return cedeTo(s,i)?[i]:[];
  return [];
}
function executeMap(i:number):void{
  const c=requireGame();
  if(tool==="inspect"){
    inspected=landOwner(i);if(free()&&inspected&&pack.states[inspected]?.i&&!pack.states[inspected].removed)c.active=inspected;
    return;
  }
  reconcile();
  if(!allowed(tool))throw Error("This tool is unavailable for the current turn");
  const cells=previewCells(i);if(!cells.length)throw Error("Invalid site. "+instructions[tool]);
  const t=taskFor(tool),s=current(),previousLand=s?.cells??0,previousTowns=s?towns(s.i).length:0;
  let amount=1;
  if(tool==="found"){
    const id=foundNative(i,!inSetup());const created=pack.states[id];nation(c,id);
    if(nationName.trim())States.rename(id,nationName.trim());if(capitalName.trim())Burgs.rename(created.capital,capitalName.trim());
    nationName="";capitalName="";record(created.name+" was founded",[id]);status=created.name+" founded.";
    if(free()){c.active=id;inspected=id;tool="paint";focus(created);}
  }else{
    const state=requireState(),b=pack.cells.burg[i];
    if(tool==="paint"){
      States.setCells(state.i,cells);amount=cells.length;record(state.name+" claimed "+amount+" land cells",[state.i]);status="Claimed "+amount+" cells.";
      if(inSetup()&&previousLand<10&&(state.cells??0)>=10&&towns(state.i).length<2)tool="settle";
    }else if(tool==="settle"){
      const [x,y]=pack.cells.p[i],id=Burgs.add(x,y);
      if(burgName.trim())Burgs.rename(id,burgName.trim());burgName="";States.collectStatistics();record(state.name+" founded "+pack.burgs[id].name,[state.i]);status=pack.burgs[id].name+" founded.";connectSettlements(record);
      if(inSetup()&&previousTowns<2&&towns(state.i).length>=2)tool="inspect";
    }else if(tool==="road"){
      const road=roadAt(state.i,i);if(!road)throw Error("Choose an existing trail");investRoad(c,state,road.i);record(state.name+" invested in a road",[state.i]);status="Road upgraded.";
    }else if(tool==="market"){
      if(!Markets.addMarket(b))throw Error("Market could not be created");Markets.expand();record(state.name+" opened a market at "+pack.burgs[b].name,[state.i]);status="Market established.";
    }else if(tool==="develop"){
      const region=frontier(i,3,j=>pack.cells.c[j],j=>landOwner(j)===state.i&&Development.isPeopled(j));
      for(const j of region)Development.setCells(Math.min(100,Development.ofCell(j)+2),[j]);record(state.name+" invested in development",[state.i]);status="Regional development improved.";
    }else if(tool==="recruit"){
      recruitNative(state,unit,count,b,regiment<0?undefined:regiment);Layers.show("military");record(state.name+" recruited "+count+" "+unit,[state.i]);status="Troops raised.";
    }else if(tool==="secede"){
      const id=secedeNative(state,b);nation(c,id);record(pack.states[id].name+" broke away from "+state.name,[state.i,id]);status="A new nation has declared independence.";
    }else if(tool==="cede"){
      const enemy=cedeTo(state,i);if(!enemy)throw Error("No enemy border");
      States.setCells(enemy,[i]);if(!t||t.done===0)applyLosses(state,.15);record(state.name+" surrendered territory to "+pack.states[enemy].name,[state.i,enemy]);status="Territory transferred.";
    }
  }
  if(t){progressTask(t,amount);if(t.done>=t.max)tool="inspect";}
  redraw();
}
function syncNativeChrome():void{
  const restricted=!!campaign;
  document.body.classList.toggle("ko-restricted",restricted);
  const grid=document.getElementById("regenerateFeature");
  grid?.previousElementSibling?.classList.toggle("ko-hide-native",restricted);
  const transform=document.getElementById("openTransformTool")?.parentElement;
  transform?.classList.toggle("ko-hide-native",restricted);
  transform?.previousElementSibling?.classList.toggle("ko-hide-native",restricted);
}
function saveCampaign(): void {
  reconcile();
  document.getElementById("ko-preview")?.remove(); document.getElementById("ko-selection")?.remove();
  const data: SaveFile = { format: "kingdomos-campaign", world: Save.prepareMapData(), campaign: requireGame() };
  drawPreview(); drawSelection();
  const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" }));
  const a = document.createElement("a"); a.href = url; a.download = "KingdomOS-turn-" + data.campaign.turn + ".kingdom.json"; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function validSave(value: unknown): value is SaveFile {
  if (!value || typeof value !== "object") return false;
  const v = value as SaveFile, c = v.campaign;
  return v.format === "kingdomos-campaign" && typeof v.world === "string" && v.world.includes("\r\n") && c?.version === 1 &&
    Number.isInteger(c.turn) && c.turn >= 1 && Number.isInteger(c.year) && Number.isInteger(c.rng) && Number.isInteger(c.active) &&
    Array.isArray(c.hand) && Array.isArray(c.log) && !!c.nations && typeof c.nations === "object" &&
    Object.values(c.nations).every(n => Number.isFinite(n.gold) && Number.isInteger(n.ap) && n.ap >= 0 && n.ap <= 3 && Number.isFinite(n.income));
}
function loadCampaign(): void {
  const input = document.createElement("input"); input.type = "file"; input.accept = ".json";
  input.onchange = async () => {
    const file = input.files?.[0]; if (!file) return;
    try {
      const v: unknown = JSON.parse(await file.text());
      if (!validSave(v)) throw new Error("Invalid campaign file");
      pending = v; busy = true; status = "Loading native map…"; render();
      pendingTimer = setTimeout(() => { pending = null; busy = false; status = "Map load was not confirmed. Use native map import or try again."; render(); }, 30000);
      Load.uploadMap(new Blob([v.world]));
    } catch (error) { pending = null; busy = false; status = String(error); render(); }
  };
  input.click();
}
function elem<K extends keyof HTMLElementTagNameMap>(tag: K, text = "", cls = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; return e;
}
function button(parent: HTMLElement, title: string, fn: () => void, disabled = false, detail = ""): HTMLButtonElement {
  const b = elem("button", title); b.type = "button"; b.disabled = disabled || busy; b.title = detail; b.onclick = () => safe(fn); parent.append(b); return b;
}
function select(parent: HTMLElement, caption: string, entries: [number | string, string][], value: number | string, fn: (v: string) => void): void {
  const label = elem("label", caption), s = elem("select");
  for (const [id, name] of entries) { const o = elem("option", name); o.value = String(id); s.append(o); }
  s.value = String(value); s.onchange = () => { fn(s.value); render(); }; label.append(s); parent.append(label);
}
function field(parent: HTMLElement, caption: string, value: string, change: (v: string)=>void): void {
  const l=elem("label",caption), input=elem("input"); input.value=value; input.maxLength=70; input.placeholder="Auto-generated"; input.oninput=()=>change(input.value); l.append(input); parent.append(l);
}

function iconTool(parent:HTMLElement,t:Tool):void{
  const b=button(parent,glyph[t],()=>chooseTool(t),!allowed(t),labels[t]);b.dataset.tool=t;b.setAttribute("aria-label",labels[t]);b.setAttribute("aria-pressed",String(tool===t));if(tool===t)b.classList.add("ko-active");
}
function toolControls(p:HTMLElement):void{
  if(tool==="inspect")return;
  p.append(elem("small",instructions[tool]));
  if(tool==="found"){field(p,"Nation name",nationName,v=>{nationName=v;});field(p,"Capital name",capitalName,v=>{capitalName=v;});}
  if(tool==="paint")select(p,"Brush size",[[1,"1 cell"],[3,"3 cells"],[8,"8 cells"],[12,"12 cells"],[24,"24 cells"]],brush,v=>{brush=Number(v);drawPreview();});
  if(tool==="settle"){field(p,"Settlement name",burgName,v=>{burgName=v;});p.append(elem("small","Game placement needs suitable land and at least one intervening cell from existing settlements."));}
  if(tool==="recruit"){
    const s=current();if(s){
      const choices=recruitmentOptions(s);if(!choices.some(u=>u.name===unit))unit=choices[0]?.name??"";
      const limit=choices.find(u=>u.name===unit)?.count??0;count=Math.max(1,Math.min(count,limit||1));
      select(p,"Unit",choices.map(u=>[u.name,u.name+" (up to "+u.count+")"]),unit,v=>{unit=v;});
      const l=elem("label","Quantity"),input=elem("input");input.type="number";input.min="1";input.max=String(limit);input.value=String(count);input.oninput=()=>{count=Number(input.value);};l.append(input);p.append(l);
      select(p,"Regiment",[[-1,"New regiment"],...(s.military??[]).filter(r=>!r.n).map(r=>[r.i,r.name] as [number,string])],regiment,v=>{regiment=Number(v);});
      p.append(elem("small","Available: "+limit+" troops based on manpower and equipment in the last economy run."));
    }
  }
  button(p,"Cancel tool",()=>chooseTool("inspect"));
}
function renderTask(parent:HTMLElement,t:HistoricalTask):void{
  const row=elem("div","","ko-task"),tTool=tools[t.kind],done=t.done>=t.max;
  const action=button(row,glyph[tTool]+"  "+labels[tTool],()=>chooseTool(tTool),done);
  action.classList.add("ko-task-action");if(tool===tTool)action.classList.add("ko-active");
  const detail=elem("div","","ko-task-detail");
  detail.append(elem("small",t.done+" / "+t.max+" "+(t.kind==="expand"||t.kind==="cede"?"cells":"actions")+" · "+(t.done>=t.max?"Complete":t.min>t.done?"Resolves automatically if ignored":"Optional")));
  const bar=elem("div","","ko-progress"),fill=elem("div");fill.style.width=(t.max?100*t.done/t.max:100)+"%";bar.append(fill);detail.append(bar);row.append(detail);parent.append(row);
}
function renderIntel(p:HTMLElement,s:State):void{
  const a=Accounts.ofState(s.i),out=Accounts.getOutput(s.i),trade=Accounts.getTrade(s.i);
  p.append(elem("small","ECONOMIC INTELLIGENCE · LAST RUN"),elem("p","People "+nfmt(a?.people??0)+" · Prosperity "+Math.round((a?.prosperity??0)*100)+"%"));
  const goods=options.map.goods.filter(g=>out[g.i]||trade.importedUnits[g.i]||trade.exportedUnits[g.i]).sort((a,b)=>(out[b.i]||0)-(out[a.i]||0)).slice(0,12);
  for(const g of goods)p.append(elem("small",g.name+" · Made "+nfmt((out[g.i]||0)/(g.value||1))+" · In "+nfmt(trade.importedUnits[g.i]||0)+" · Out "+nfmt(trade.exportedUnits[g.i]||0)));
  p.append(elem("small","Regiments: "+(s.military?.length??0)+" · Land/sea power "+nfmt(Military.getPower(s.i))));
}
function render():void{
  if(!panel)return;syncNativeChrome();reconcile();panel.replaceChildren();
  const header=elem("header","","ko-top");header.append(elem("strong","KINGDOMOS"));
  if(campaign){
    const c=campaign, featured=pack.states[director(c).opportunity?.state??c.active];
    const values:Record<Stat,string>={year:"Year "+c.year,turn:"Turn "+c.turn,kingdom:featured?.name??"No nation",nations:livingStates().length+" nations",burgs:pack.burgs.filter(b=>b?.i&&!b.removed).length+" settlements",population:nfmt(worldPeople())+" people",treasury:nfmt(c.nations[featured?.i??0]?.gold??0)+" G"};
    if(inSetup())header.append(elem("small","WORLD SETUP"));
    else for(const key of stats)header.append(elem("small",values[key]));
    button(header,"⚙",()=>{statsOpen=!statsOpen;},false,"Configure statistics").setAttribute("aria-label","Configure statistics");
  }else header.append(elem("small","NEW WORLD"));
  button(header,collapsed?"Show game":"Hide game",()=>{collapsed=!collapsed;hoverCell=-1;drawPreview();drawSelection();});panel.append(header);if(collapsed)return;
  if(statsOpen&&campaign){const p=elem("section","","ko-stat-settings");p.append(elem("strong","Information bar"));for(const key of statOptions){const l=elem("label",key),input=elem("input");input.type="checkbox";input.checked=stats.includes(key);input.onchange=()=>{stats=input.checked?[...stats,key]:stats.filter(k=>k!==key);localStorage.setItem("kingdomos-stats",JSON.stringify(stats));render();};l.append(input);p.append(l);}panel.append(p);}
  if(!campaign){
    const p=elem("section","","ko-welcome");p.append(elem("h2","Every kingdom begins somewhere."),elem("p","Choose a world to shape."));
    button(p,"Start fresh frontier",()=>start(true)).classList.add("ko-primary");p.append(elem("small","Keep terrain, resources, cultures and rural people."));
    button(p,"Keep existing nations",()=>start(false));button(p,"Generate another map",()=>regeneratePrompt());button(p,"Import .map",pickMapFile);button(p,"Load campaign",loadCampaign);
    if(status)p.append(elem("p",status,"ko-status"));panel.append(p);return;
  }
  const c=campaign,s=current(),setup=inSetup(),d=director(c),o=d.opportunity;
  const toolbar=elem("nav","","ko-tools");toolbar.setAttribute("aria-label","Map tools");
  for(const t of ["inspect","found","paint","settle"] as Tool[])iconTool(toolbar,t);
  panel.append(toolbar);
  const p=elem("section","","ko-info"),display=free()?s:pack.states[inspected||c.active]??s;
  p.append(elem("small",setup?"ACTIVE NATION":display?.i===o?.state?"FEATURED KINGDOM":"INSPECTED KINGDOM"));
  if(free())select(p,"Nation",[[0,"Choose nation"],...livingStates().map(st=>[st.i,st.name] as [number,string])],c.active,v=>{c.active=Number(v);inspected=c.active;chooseTool("inspect");});
  if(display?.i&&!display.removed){
    const name=elem("h2"),swatch=elem("span","","ko-swatch");swatch.style.background=display.color||"#b8a16e";name.append(swatch,document.createTextNode(display.name));p.append(name);
    p.append(elem("small",(display.cells??0)+" cells · "+towns(display.i).length+" settlements"));
    const cap=capitalOf(display);if(cap){p.append(elem("small","Capital: "+cap.name));button(p,"Focus capital",()=>focus(display));}
    if(!setup){button(p,"Refresh economy",()=>{Pack.markChanged();States.collectStatistics();rerunEconomy();status="Economy refreshed; year unchanged.";});button(p,showIntel?"Hide economy":"Economy",()=>{showIntel=!showIntel;});if(showIntel)renderIntel(p,display);}
  }
  if(!setup&&o&&display?.i!==o.state)button(p,"Return to featured kingdom",()=>{inspected=o.state;focus(pack.states[o.state],true);});
  if(selectedCell>=0&&isLand(selectedCell))p.append(elem("small","Selected: "+(pack.states[landOwner(selectedCell)]?.name||"Neutral")+" · "+(pack.burgs[pack.cells.burg[selectedCell]]?.name||"No settlement")));
  button(p,"Save",saveCampaign);button(p,"Load",loadCampaign);button(p,"New campaign",()=>{if(window.confirm("Return to world selection? Save first.")){campaign=null;tool="inspect";selectedCell=-1;drawSelection();drawPreview();}});
  if(!setup){button(p,"Chronicle",()=>{chooseTool("inspect");openTab("toolsTab");document.getElementById("openChronicleButton")?.click();});button(p,"Annual report",()=>{reportOpen=!reportOpen;},!d.report);}
  panel.append(p);
  if(setup){
    const guide=elem("section","","ko-guide"),land=s?.cells??0,settlements=s?towns(s.i).length:0,step=!s?1:land<10?2:settlements<2?3:4;
    const progress=elem("div","","ko-steps");["Capital","Territory","Settlement","History"].forEach((label,i)=>progress.append(elem("span",(i+1)+". "+label,i+1===step?"ko-now":i+1<step?"ko-done":"")));guide.append(progress);
    guide.append(elem("h2",tool==="found"?"Place a capital":tool==="paint"?"Paint your kingdom":tool==="settle"?"Place a settlement":step===4?"Your kingdom is ready":"Build your starting world"));
    toolControls(guide);
    if(tool==="inspect"){if(step===1)button(guide,"Place capital",()=>chooseTool("found"));else if(step===2)button(guide,"Paint territory",()=>chooseTool("paint"));else if(step===3)button(guide,"Place settlement",()=>chooseTool("settle"));}
    if(s)button(guide,step>=4?"Begin history":"Skip remaining setup",finishSetup).classList.add("ko-primary");
    guide.append(elem("small","Setup is free. Aim for at least 10 cells before placing a second settlement, with a gap between burgs."));
    if(s&&step===2)guide.append(elem("small",(s.cells??0)+" / 10 land cells. Continue painting to establish room for settlement."));
    if(status)guide.append(elem("p",status,"ko-status"));panel.append(guide);return;
  }
  if(o){
    const e=elem("section","","ko-opportunity");
    const h=elem("div","","ko-event-heading");h.append(elem("small","THIS YEAR · "+(pack.states[o.state]?.name??"Lost kingdom")));button(h,eventsCollapsed?"Expand":"Collapse",()=>{eventsCollapsed=!eventsCollapsed;});e.append(h);
    if(!eventsCollapsed){e.append(elem("h2",o.title),elem("p",o.description));
    for(const t of o.tasks)renderTask(e,t);
    if(!o.tasks.length)e.append(elem("small","No player action required."));
    if(d.regional&&pack.states[d.regional]?.i&&!pack.states[d.regional].removed){const neighbor=pack.states[d.regional];e.append(elem("h3","Regional opportunity"),elem("p","Envoys from "+neighbor.name+" seek improved relations."));button(e,d.regionalResolved?"Accord reached":"Broker an accord",()=>{const state=requireState();const relation=state.diplomacy?.[neighbor.i];if(relation==="Enemy")throw Error("The nations are now at war.");States.setRelation(state.i,neighbor.i,relation==="Friendly"?"Ally":"Friendly");d.regionalResolved=true;record(state.name+" reached a diplomatic accord with "+neighbor.name,[state.i,neighbor.i]);},!!d.regionalResolved);}
    if(tool!=="inspect")toolControls(e);
    }panel.append(e);
  }
  if(reportOpen&&d.report){const report=elem("section","","ko-report");report.append(elem("h2","Annual report · "+d.report.year));button(report,"Close",()=>{reportOpen=false;});report.append(elem("p",d.report.featured+" · "+d.report.states+" nations · "+d.report.burgs+" burgs · "+nfmt(d.report.people)+" people"));for(const entry of d.report.entries)report.append(elem("p",entry));panel.append(report);}
  const bottom=elem("section","","ko-turn");
  if(o)bottom.append(elem("small",(canConclude(o)?"Ready to advance":"Unresolved world event will resolve automatically")+" · "+Math.max(0,livingStates().length-1)+" other nations simulating"));
  else bottom.append(elem("small","No featured nation this year"));
  button(bottom,"Advance turn",advance).classList.add("ko-primary");
  button(bottom,"Sync tasks",()=>{reconcile();status="Task progress reconciled with current world data.";});
  if(!setup){button(bottom,d.objective?"Objective "+Math.min(d.completed,20)+"/20":"Set optional objective",()=>{d.objective=d.objective?undefined:"chronicle";},false,"Complete 20 years with historical interventions; endless play remains available.");}
  if(status){const msg=elem("small",status,"ko-status");msg.setAttribute("role","status");bottom.append(msg);}panel.append(bottom);
}
function drawPreview():void{
  document.getElementById("ko-preview")?.remove();
  if(collapsed||hoverCell<0||!campaign||tool==="inspect")return;
  const view=document.getElementById("viewbox");if(!view)return;
  const group=document.createElementNS("http://www.w3.org/2000/svg","g");group.id="ko-preview";group.setAttribute("pointer-events","none");
  const cells=previewCells(hoverCell),valid=cells.length>0;
  for(const i of valid?cells:[hoverCell]){
    const p=document.createElementNS("http://www.w3.org/2000/svg","polygon");p.setAttribute("points",Pack.getPolygon(i).map(v=>v.join(",")).join(" "));
    p.setAttribute("fill",valid?"#71ed9f":"#e15b55");p.setAttribute("fill-opacity",".42");p.setAttribute("stroke",valid?"#276c43":"#a12624");p.setAttribute("stroke-width","1.4");p.setAttribute("vector-effect","non-scaling-stroke");group.append(p);
  }view.append(group);
}
function mapCell(e: MouseEvent): number|undefined{
  const map=document.getElementById("map"),view=document.querySelector<SVGGElement>("#viewbox");
  if(!map||!(e.target instanceof Node)||!map.contains(e.target)||!view)return;
  const matrix=view.getScreenCTM();if(!matrix)return;
  const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
  if(p.x<0||p.y<0||p.x>options.map.graph.width||p.y>options.map.graph.height)return;
  return Pack.findCell(p.x,p.y);
}
function drawSelection(): void {
  document.getElementById("ko-selection")?.remove();
  if (selectedCell < 0 || !campaign || collapsed || tool !== "inspect") return;
  const view = document.getElementById("viewbox"); if (!view) return;
  const poly = document.createElementNS("http://www.w3.org/2000/svg","polygon");
  poly.id = "ko-selection"; poly.setAttribute("points",Pack.getPolygon(selectedCell).map(p=>p.join(",")).join(" "));
  poly.setAttribute("fill","#ffcf4b"); poly.setAttribute("fill-opacity",".25"); poly.setAttribute("stroke","#ffcf4b"); poly.setAttribute("stroke-width","2"); poly.setAttribute("vector-effect","non-scaling-stroke"); poly.setAttribute("pointer-events","none"); view.append(poly);
}

function mount():void{
  if(!panel){
    for(const command of MAP_COMMANDS){const run=command.run;command.run=(...args)=>{if(campaign){if(/^(regenerate|openSubmapTool|openTransformTool|openWrapTool|newMap|editHeightmapButton|selectHeightmap)/.test(command.id)){tip("Unavailable during a campaign. Save and leave the campaign first.",false,"warn");return;}tool="inspect";hoverCell=-1;drawPreview();}return run(...args);};}
    panel=elem("div","","ko-shell");panel.id="kingdomos-panel";document.body.append(panel);
    panel.addEventListener("keydown",e=>e.stopPropagation());
    document.addEventListener("pointermove",e=>{
      if(!campaign||collapsed||busy||options.app.mode||tool==="inspect")return;
      const id=mapCell(e)??-1;if(id!==hoverCell){hoverCell=id;drawPreview();}
    },true);
    document.addEventListener("click",e=>{
      if(!campaign||collapsed||busy||options.app.mode||e.button!==0||e.defaultPrevented)return;
      const id=mapCell(e);if(id===undefined){if(e.target instanceof Element&&e.target.closest("#optionsContainer,#dialogs")){tool="inspect";hoverCell=-1;drawPreview();}return;}selectedCell=id;
      if(tool==="inspect"){executeMap(id);drawSelection();setTimeout(render,0);return;}
      e.stopImmediatePropagation();
      safe(()=>executeMap(id));hoverCell=-1;drawPreview();drawSelection();
    },true);
    document.addEventListener("keydown",e=>{if(campaign&&(e.code==="F2"||(e.shiftKey&&["KeyW","KeyH"].includes(e.code)))){e.preventDefault();e.stopImmediatePropagation();}},true);
    document.addEventListener("keyup",e=>{if(campaign&&(e.code==="F2"||(e.shiftKey&&["KeyW","KeyH"].includes(e.code)))){e.preventDefault();e.stopImmediatePropagation();}},true);
    document.addEventListener("keyup",e=>{if(campaign&&e.shiftKey&&tool!=="inspect"){tool="inspect";hoverCell=-1;drawPreview();}},true);
    document.addEventListener("keydown",e=>{if(e.key==="Escape"&&campaign&&!collapsed&&tool!=="inspect"&&!options.app.mode){chooseTool("inspect");render();}});
    window.addEventListener("kingdomos:map-tooltip",e=>{
      if(!campaign||collapsed||options.app.mode||!["found","settle","paint","market","develop"].includes(tool))return;
      const i=(e as CustomEvent<{cell:number}>).detail.cell;
      try{tip(escapeHtml(siteInformation(i)+" · "+(previewCells(i).length?"Valid site":"Invalid site")));e.preventDefault();}catch(error){console.warn("Site tooltip failed",error);}
    });
  }render();
}
window.addEventListener("map:generated",()=>{
  if(new URLSearchParams(location.search).get("kingdomos")!=="1")return;
  mapReady=true;selectedCell=-1;hoverCell=-1;tool="inspect";inspected=0;brush=3;
  if(pending){
    const loaded=pending;pending=null;clearTimeout(pendingTimer);busy=false;
    const header=loaded.world.split("\r\n")[0].split("|");
    if(header[3]===options.map.seed&&header[4]===String(options.map.graph.width)&&header[5]===String(options.map.graph.height)){
      campaign=loaded.campaign;campaign.phase??="play";options.map.lore.calendar.year=campaign.year;
      if(!inSetup()&&!campaign.director?.opportunity)nextOpportunity();
      else if(!inSetup()){campaign.active=director(campaign).opportunity?.state??0;inspected=campaign.active;reconcile();}
      status="Campaign restored.";
    }else{campaign=null;status="Loaded map does not match the campaign.";}
  }else{campaign=null;status="";}
  setTimeout(mount,0);
});
