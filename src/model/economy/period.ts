import { exportScore, importScore } from "./trade-priority";
import { getNeedsCost, DEMAND_TARGET_FACTORS, WANT_LIMITS, WANT_SHARES, DEMAND_PRIORITY } from "./demand";
import {EXPENSES, noExpenses, type Expense} from "@/data/expenses";
import {Corruption} from "./corruption";
import {Goods} from "./goods-generator";
import type { Deal, BurgProduction } from "@/types/economy";
import { rn } from "@/utils/number-utils";
import { Pack } from "../graph/pack-generator";
import { Markets } from "./markets-generator";
import { Taxes } from "./taxes";
import { Trade } from "./trade";
import { DEAL_KINDS, Deals } from "./deals";
import { Output } from "./output";
import { decentralized, ruralPurchase, isAurora, isIsolatedTribe, isPrivateMetal, canStock } from "./aurora";

const SURPLUS_RATE = 0.7;
const EXTRA_CONSUMPTION = 0.1;
const INVESTMENT_SHARE = 0.15;
const EQUIPMENT_MONTHS = 2;

export type OrderBook = {
  previous?:OrderBook;
  edited?:number[];
  baseline?: ReturnType<typeof snapshot>;

  rows: Deal[];
  towns: Record<number, {population:number; production:BurgProduction; expansion?:number; partner?:number; share:number}>;
  stocks:Record<string,number>;
  prices: Record<string,number>;
};
const key = (m:number,g:number)=>m+"/"+g;
function snapshot(){
 return {
  rows:pack.deals,
  markets:pack.markets.map(m=>({id:m.i,goods:m.goods})),
  burgs:pack.burgs.filter(b=>b.i&&!b.removed).map(b=>({id:b.i!,population:b.population,production:b.production,treasury:b.treasury,product:b.product,pollTaxPaid:b.pollTaxPaid,informalBalance:b.informalBalance})),
  states:pack.states.map(({economy:e})=>e&&({treasury:e.treasury,collected:e.collected,pocketed:e.pocketed,spent:{...e.spent}}))
 };
}
function capture(): OrderBook {
 const towns:OrderBook["towns"]={};
 const prices:Record<string,number>={};
 const stocks:Record<string,number>={};
 for(const m of pack.markets) for(const [g,row] of Object.entries(m.goods)) {prices[key(m.i,+g)]=row.price;stocks[key(m.i,+g)]=row.stock}
 for(const b of pack.burgs) if(b.i&&!b.removed) towns[b.i]={population:b.population||0,production:b.production||[],partner:b.informalPartner,share:b.informalBalance||0};
 return {rows:pack.deals,towns,prices,stocks};
}

function editBook(){
 // A correction to a closed period uses its executed quantities, including rationed orders.
 return options.map.contracts?.baseline?options.map.contracts:capture();
}
export function planIntegration(id:number,rows:Deal[],production:BurgProduction,partner?:number,share=0,replace=false){
 const book=editBook();
 const towns={...book.towns,[id]:{population:pack.burgs[id].population||0,production,partner,share}};
 const edited=replace ? [...new Set([...(book.edited??[]),id])] : book.edited;
 const other=replace ? book.rows.filter(d=>d[0]!==id) : book.rows;
 return settle({...book,towns,edited,rows:other.concat(rows)},false,undefined,undefined,id);
}

export function editTown(id:number,population?:number){
 if(!isAurora()||!pack.deals?.some(d=>d[0]===id)&&!options.map.contracts?.rows.some(d=>d[0]===id))return;
 settle({...editBook()},false,id,population);
}

// One in-memory checkpoint. Restore only fields written by the monthly settlement.
let previousMonth: (() => void) | undefined;

export function advanceWithUndo() {
 const before = snapshot();
 const {contracts, priceAnchors, economyMonth} = options.map;
 const rural = pack.markets.map(m => m.rural);
 nextMonth();
 const revision = Pack.revision, settled = pack.deals;
 previousMonth = () => {
   if (settled !== pack.deals || revision !== Pack.revision)
     throw Error("После расчёта карта изменилась. Откат отменён.");
   pack.deals = before.rows;
   before.markets.forEach(({goods}, i) => {
     pack.markets[i].goods = goods;
     pack.markets[i].rural = rural[i];
   });
   for (const {id, population, ...fields} of before.burgs) Object.assign(pack.burgs[id], fields);
   before.states.forEach((state,i) => { if (state) Object.assign(pack.states[i].economy, state); });
   Object.assign(options.map, {contracts, priceAnchors, economyMonth});
   previousMonth = undefined;
   Pack.markChanged();
 };
}

export function undoMonth() {
 if (!previousMonth) throw Error("Нет предыдущего месяца для отката в этой сессии.");
 previousMonth();
}

export function nextMonth(){
 return runPeriod();
}

// Plan only the affected agreements. The closed month's ledger stays untouched.
export function reviewTreaties(pairs: Set<string>){
 if (pairs.size && isAurora()) runPeriod(pairs);
}

export const treatyKey = (a:number,b:number) => key(Math.min(a,b),Math.max(a,b));

function runPeriod(review?: Set<string>){
 if(!isAurora())throw Error("Откройте карту Авроры");
 // The map loader fills the arrays before rebuilding their indexes.
 if(!pack.markets?.length||pack.markets.some(m=>Markets.get(m.i)!==m)||
    options.map.goods.some(g=>Goods.get(g.i)!==g))throw Error("Дождитесь загрузки рынков и товаров Авроры");
 const current=options.map.contracts??capture();
 const prior=current.previous;
 if(!prior)return settle({...current},true,undefined,undefined,undefined,review);
 const edited=new Set(current.edited);
 const retained=prior.rows.filter(d=>!edited.has(d[0]));
 const ids=new Set(retained.map(d=>d[0]));
 const towns={...current.towns,...prior.towns};
 for(const id of edited)towns[id]=current.towns[id];
 settle({stocks:prior.stocks,rows:retained.concat(current.rows.filter(d=>!ids.has(d[0]))),towns,prices:{...current.prices,...prior.prices}},true,undefined,undefined,undefined,review);
}

function settle(book:OrderBook,month:boolean,edit?:number,population?:number,preview?:number,agreements?:Set<string>){
 const removed=population===undefined?edit:undefined;
 const alive=(id:number)=>id!==removed&&pack.burgs[id]?.i&&!pack.burgs[id].removed;
 const people=(id:number)=>id===edit?population||0:pack.burgs[id].population||0;
 const base=month?undefined:book.baseline??snapshot();
 if(base){
  const existing=new Set(base.rows.map(d=>d[0]));
  const original=base.burgs.filter(b=>b.production?.length||b.treasury||b.pollTaxPaid||existing.has(b.id));
  const same=original.every(b=>alive(b.id)&&people(b.id)===(b.population||0));
  if(!book.edited?.some(alive)&&preview===undefined&&same&&!book.rows.some(d=>alive(d[0])&&!existing.has(d[0]))){
    pack.deals=base.rows;
    for(const m of base.markets)Markets.get(m.id)!.goods=m.goods;
    for(const {id,population,...fields} of base.burgs)if(alive(id))Object.assign(pack.burgs[id],fields);
    base.states.forEach((v,i)=>{if(v)Object.assign(pack.states[i].economy,structuredClone(v))});
    options.map.contracts=book.previous;
    Pack.markChanged();
    return;
  }
 }
 const openings=new Map(base?.markets.map(m=>[m.id,m.goods]));
 const amounts=new Map<string,{market:number;good:number;opening:number;price:number;rural:number;available:number;wanted:number;inputs:number;sold:number;factor:number}>();
 function bucket(m:number,g:number){
  const k=key(m,g);
  let entry=amounts.get(k);
  if(!entry){
   const row=(openings.get(m)??Markets.get(m)?.goods)?.[g];
   const price=book.prices[k]??row?.price??Goods.get(g)?.value??1;
   entry={rural:0,market:m,good:g,opening:row?.stock||0,price,available:row?.stock||0,wanted:0,inputs:0,sold:0,factor:1};
   amounts.set(k,entry);
  }
  return entry;
 }
 function availableWithRural(item: ReturnType<typeof bucket>) {
   const reserve = book.stocks[key(item.market, item.good)] || 0;
   const draw = item.inputs + item.wanted - item.sold - Math.max(0, item.opening - reserve);
   return item.opening + rn(Math.min(item.rural, Math.max(0, draw)), 2);
 }
 // Undo only the current period's completed movements when editing within that period.
 if(!month)for(const [,m,g,k,u] of base!.rows)if(k!==3 && k!==DEAL_KINDS.surplus)bucket(m,g).available+=k===0?-u:u;
 const ruralPeople = new Map<number, number>();
 const ruralTaxes=new Map<number,Map<number,number>>();
 if(month){
  Trade.measureRoutes();
  const rural=Output.getRural();
  for(const cell of pack.cells.i){
   const market=Markets.get(pack.cells.market[cell]);
   if(!market||isIsolatedTribe(pack.cells.state[cell])!==isIsolatedTribe(Markets.getState(market)))continue;
   const state=pack.cells.state[cell];
   if (!isIsolatedTribe(state)) {
     ruralPeople.set(market.i, (ruralPeople.get(market.i) || 0) + (pack.cells.pop[cell] || 0));
   }
   const tax=Taxes.getPollTaxDue(state,pack.cells.pop[cell]||0);
   if(tax&&!isIsolatedTribe(state)){
     const due=ruralTaxes.get(market.i)??new Map<number,number>();
     due.set(state,(due.get(state)||0)+tax);
     ruralTaxes.set(market.i,due);
   }
   for(const [g,n] of Object.entries(rural[cell])){
    const good=Goods.get(+g);
    if(good&&canStock(good.name,Markets.getState(market)))bucket(market.i,+g).rural+=n;
   }
  }

 }
 const scale:Record<number,number>={};
 // Each manufacturing line has its own input constraint.
 type Line = {good:number; load:number; external:number; ordered:number; internal:number; output?:number};
 const lines=new Map<number,Map<number,Line>>();
 function line(id:number,good:number){
   let town=lines.get(id);
   if(!town){town=new Map();lines.set(id,town)}
   let found=town.get(good);
   if(!found){found={good,load:1,external:0,ordered:0,internal:0};town.set(good,found)}
   return found;
 }
 const capitalCost:number[] = [], freeProfit:number[] = [], invested:number[] = [], investmentBudget:number[] = [];
 const productionScale = (id:number) => (scale[id] ?? 1)*(1+(month ? book.towns[id]?.expansion || 0 : 0));
 const blockedInputs=new Set<string>();
 for(const [id,town] of Object.entries(book.towns))if(alive(+id)){
  scale[+id]=town.population?people(+id)/town.population:1;

 }

 const terms=Trade.getTradeTerms();
 const expenseByOrder=new Map<Deal,Expense>();
 // The old map can mark a scriptorium as a deposit. Keep the scribes, but
 // procure any missing ink and writing material through ordinary input orders.
 const named=(name:string)=>options.map.goods.find(g=>g.name===name);
 const books=named("Books"),ink=named("Ink"),paper=named("Paper"),leather=named("Leather");
 const materials=new Map<string,number>();
 for(const [id,,g,k,u] of book.rows){
   if(k===2||k===4||k===DEAL_KINDS.investment)continue;
   const code=key(id,g);
   materials.set(code,(materials.get(code)||0)+(k===1?u:-u));
 }
 function used(id:number,g:number){
   const made=book.towns[id]?.production.find(([good])=>good===g)?.[1]||0;
   return Math.max(0,rn(made+(materials.get(key(id,g))||0),2));
 }
 const supplies:Deal[]=[];
 if(month&&books&&ink&&paper&&leather){
   const inkPerBook=books.recipes?.find(r=>r[ink.i])?.[ink.i];
   for(const [code,town] of Object.entries(book.towns)){
     const id=+code, copies=town.production.find(([g])=>g===books.i)?.[1];
     if(!copies||!alive(id)||!inkPerBook)continue;
     const burg=pack.burgs[id],home=Markets.ofBurg(burg);
     const support=(home?.goods[paper.i]?.stock||0)>0?paper:leather;
     const orders:[typeof ink,number][]=[
       [ink,copies*inkPerBook-used(id,ink.i)],
       [support,copies-used(id,paper.i)-used(id,leather.i)]
     ];
     for(const [good,short] of orders){
       if(short<0.005)continue;
       if(!home||!(home.goods[good.i]?.price>0)){line(id,books.i).load=0;continue}
       const quote=Trade.quoteMarket(home,good.i,burg,terms);
       if(!Number.isFinite(quote.buyPrice)||quote.buyPrice<=0){line(id,books.i).load=0;continue}
       const reference=book.prices[key(home.i,good.i)]??home.goods[good.i].price;
       const price=(quote.buyPrice-quote.carriage)*reference/home.goods[good.i].price+quote.carriage;
       supplies.push([id,home.i,good.i,1,rn(short,2),price,0,0,quote.carriage]);
       materials.set(key(id,good.i),rn((materials.get(key(id,good.i))||0)+short,2));
     }
   }
 }
 function surplusSale(id:number,m:number,g:number,units:number):Deal {
   const good = Goods.get(g)!;
   const rate = isPrivateMetal(good) ? good.value : rn(good.value * SURPLUS_RATE, 4);
   const tax = rn(units * rate * Taxes.getSalesTax({state:pack.burgs[id].state||0}), 2);
   return [id, m, g, DEAL_KINDS.surplus, units, rate, tax, 0, 0];
 }
 const revisions = new Map<Deal, Deal[]>();
 function updateRoutes(){
  // Merge lots on the same route so repeated reviews cannot multiply rows indefinitely.
  const routes = new Map<string, Deal>();
  const changedRoutes = new Set<string>();
  for (const lots of revisions.values()) {
    for (const row of lots) changedRoutes.add(row.slice(0,4).join("/"));
  }
  book.rows = book.rows.flatMap(original => {
    if (!alive(original[0])) return [];
    return (revisions.get(original) ?? [original]).map(row => revisions.size ? [...row] as Deal : row).filter(row => {
      if (!row[4]) return false;
      if (row[3] > 2 || !revisions.size) return true;
      const route = row.slice(0,4).join("/");
      if (!changedRoutes.has(route)) return true;
      const prior = routes.get(route);
      if (!prior) {
        routes.set(route, row);
        return true;
      }
      if(row[9]!==undefined) prior[9]=row[9];
      const total = rn(prior[4] + row[4], 6);
      for (const i of [5,8] as const) prior[i] += (row[i]-prior[i])*row[4]/total;
      prior[4] = total;
      prior[6] += row[6];
      prior[7] += row[7];
      return false;
    });
  });
 }
 function margin(m: NonNullable<ReturnType<typeof Markets.get>>,state:number){
   const rate=Markets.getMarginRate(m);
   return pack.states[state]?.tradePartners?.includes(Markets.getState(m)) ? rate*0.75 : rate;
 }
 const orders=book.rows.concat(supplies).flatMap(original=>{
  let row=original;
  const [id,m,g,k,u]=row;
  const market=Markets.get(m);
  if(!alive(id)||!market||!u||month&&(k===4||k===DEAL_KINDS.investment))return [];
  let item=bucket(m,g);
  let {taxState,tariffState}=Taxes.getTaxStates(row);
  const good=Goods.get(g);
  let tariff=good?terms(taxState,tariffState,good,1)?.tariffPerUnit??"embargo":"embargo";
  const blocked=month&&k!==3&&(tariff==="embargo"||!Number.isFinite(Trade.getDecimas(market,pack.burgs[id])));
  // Requote paid cross-border carriage from the standing price, never from last month's discount.
  const town = pack.burgs[id];
  if(month && !blocked && good && k<=2 && (row[8]>0 || row[9]!==undefined || town.state && pack.states[town.state]?.tradePartners?.includes(Markets.getState(market))) && Taxes.isForeign(Markets.getState(market),town.state||0)){
    const freight=Trade.getTransport(market,town,good);
    const spread=margin(market,town.state||0);
    const negotiated=row[9]!==undefined || spread!==Markets.getMarginRate(market);
    const price=negotiated && typeof tariff==="number"
      ? k===0 ? item.price*(1-spread)-freight : item.price*(1+spread+tariff+Taxes.getSalesTax({state:taxState}))+freight
      : row[5]+(k===0?-1:1)*(freight-row[8]);
    if(Number.isFinite(price)&&price>0)row=[id,m,g,k,u,price,row[6],row[7],freight];
  }
  if(blocked){
    const burg=pack.burgs[id];
    const home=Markets.ofBurg(burg);
    // Prefer home, then the best legal, reachable replacement. Keep the standing
    // order intact so its original partner can resume when the route reopens.
    const alternatives=good?pack.markets.flatMap(target=>{
      if(target.i===m||!target.goods[g])return [];
      const local=Markets.getState(target);
      const seller=k===0?burg.state||0:local;
      const buyer=k===0?local:burg.state||0;
      const policy=terms(seller,buyer,good,1);
      if(!policy)return [];
      const freight=Trade.getTransport(target,burg,good);
      if(!Number.isFinite(freight))return [];
      const spread=margin(target,burg.state||0);
      const price=book.prices[key(target.i,g)]??target.goods[g].price;
      const quote=k===0?price*(1-spread)-freight:price*(1+spread+policy.tariffPerUnit+policy.taxPerUnit)+freight;
      if(quote<=0)return [];
      const cost=k===0 ? -exportScore(quote*(1-Taxes.getSalesTax({state:seller})-policy.tariffPerUnit),seller,buyer)
        : importScore(quote,buyer,seller);
      return [{target,quote,seller,policy,freight,cost}];
    }):[];
    const best=alternatives.sort((a,b)=>Number(b.target===home)-Number(a.target===home)||a.cost-b.cost)[0];
    if(!best){
      // No route remains. Settle locally without sending goods across the embargo.
      const state = burg.state || 0;
      if (k === 0 && good && home && !isIsolatedTribe(state) && canStock(good.name, state)) {
        const units = rn(u * productionScale(id), 2);
        return [{row:surplusSale(id, home.i, g, units), item:bucket(home.i,g), units, tariff:0, taxState:state}];
      }
      if(k===1)blockedInputs.add(key(id,g));
      return [];
    }
    item=bucket(best.target.i,g);
    taxState=best.seller;
    tariff=best.policy.tariffPerUnit;
    row=[id,best.target.i,g,k,u,best.quote,0,0,best.freight];
  }
  const units=rn(u*(k===4?1:k===2||k===DEAL_KINDS.investment?scale[id]??1:productionScale(id)),2);
  if(k===1)item.inputs+=units;
  if(k===2||k===4||k===DEAL_KINDS.investment)item.wanted+=units;
  return [{...(!blocked && {original}),row,item,units,tariff:typeof tariff==="number"?tariff:0,taxState}];
 });
 if(month){
  for(const {row:[,,,k],item,units} of orders)if(k===0)item.sold+=units;

  function reviewUnits(units: number, partner=false) {
    // Round down to the smallest tradable lot.
    return Math.floor(units * (partner ? agreements ? 50 : 30 : 10) + 1e-8) / 100;
  }
  // Record changes in unscaled contract units. Never mutate the undo snapshot.
  function redirect(order: typeof orders[number], target: Deal) {
    const original = order.original;
    if (!original) return;
    const rows = revisions.get(original) ?? [[...original] as Deal];
    const remaining = rows[0];
    const moved = Math.min(remaining[4], rn(target[4] * remaining[4] / order.units, 6));
    if (!moved) return;
    const fraction = moved / remaining[4];
    remaining[4] = rn(remaining[4] - moved, 6);
    remaining[6] *= 1 - fraction;
    remaining[7] *= 1 - fraction;
    const scale = moved / target[4];
    rows.push([target[0],target[1],target[2],target[3],moved,target[5],target[6]*scale,target[7]*scale,target[8]]);
    const next=rows[rows.length-1];
    const market=Markets.get(next[1])!;
    const rate=margin(market,pack.burgs[next[0]].state||0);
    if(rate!==Markets.getMarginRate(market)) next[9]=rate;
    revisions.set(original, rows);
  }
  // Existing exports can change destination even when the previous buyer still wants them.
  for(const order of orders.slice()){
    const [id,m0,g,kind,,p,,,delivery]=order.row;
    if(kind!==0)continue;
    const good=Goods.get(g);
    if(!good)continue;
    const previousState = Markets.getState(Markets.get(m0)!);
    const external = Taxes.isForeign(order.taxState, previousState);
    const partners = pack.states[order.taxState]?.tradePartners;
    let spare = external ? reviewUnits(order.units,true) : rn(Math.min(order.units,order.item.sold+order.item.opening-order.item.inputs-order.item.wanted),2);
    if(spare<=0)continue;
    const rate=Taxes.getSalesTax({state:order.taxState});
    // Compare at opening prices. Settlement revalues the commodity, not freight.
    const current=Markets.get(m0)?.goods[g]?.price??order.item.price;
    const oldNet=((p+delivery)*current/order.item.price-delivery)*(1-rate-order.tariff);
    const previousScore = exportScore(oldNet, order.taxState, previousState);
    const bids=pack.markets.flatMap(m=>{
      const item=amounts.get(key(m.i,g));
      if(!item||item===order.item)return [];
      const need=rn(item.inputs+item.wanted-item.sold-item.opening-item.rural,2);
      if(need<=0)return [];
      const policy=terms(order.taxState,Markets.getState(m),good,1);
      if(!policy)return [];
      const tariff=policy.tariffPerUnit;
      const freight=Trade.getTransport(m,pack.burgs[id],good);
      const share=1-margin(m,order.taxState);
      const net=((m.goods[g]?.price??item.price)*share-freight)*(1-rate-tariff);
      const partner=!!pack.states[order.taxState]?.tradePartners?.includes(Markets.getState(m));
      if(agreements && (!external || !agreements.has(treatyKey(order.taxState,Markets.getState(m)))))return [];
      if (!Number.isFinite(net) || net <= 0 || item.price*share<=freight) return [];
      const score = exportScore(net, order.taxState, Markets.getState(m));
      if (score <= previousScore && !(score === previousScore && partner && !partners?.includes(previousState))) return [];
      return [{item,need,price:item.price*share-freight,net,tariff,freight,partner,score}];
    }).sort((a,b)=>b.score-a.score||Number(b.partner)-Number(a.partner));
    let moved=0;
    for(const bid of bids){
      const limit=external ? reviewUnits(order.units+moved,bid.partner)-moved : spare;
      const n=rn(Math.min(spare,bid.need,limit),2);
      if(n<=0)continue;
      moved+=n;
      const redirected: Deal = [id,bid.item.market,g,0,n,bid.price,0,0,bid.freight];
      if (external || bid.partner) redirect(order, redirected);
      order.units=rn(order.units-n,2);
      order.item.sold-=n;
      bid.item.sold+=n;
      orders.push({row:redirected,units:n,item:bid.item,taxState:order.taxState,tariff:bid.tariff});
      spare=rn(spare-n,2);
      if(!spare)break;
    }
  }
  // Households order from local workshops with the disposable part of their last income.
  // Existing purchases count towards both spending and coverage.
  const paid:number[]=[];
  for(const [id,,,kind,u,p] of pack.deals)if(kind===2||kind===DEAL_KINDS.investment)paid[id]=(paid[id]||0)+u*p;
  const planned:number[]=[];
  const covers=new Map<number,Partial<Record<import("@/types/economy").DemandCategory,number>>>();
  for(const {row:[id,,g,k,,p],units} of orders){
    if(k!==2&&k!==3)continue;
    const cover=covers.get(id)??{};
    for(const c of DEMAND_PRIORITY)cover[c]=(cover[c]||0)+units*(Goods.get(g)?.demandCoverage?.[c]||0);
    covers.set(id,cover);
    if(k===2)planned[id]=(planned[id]||0)+units*p;
  }
  for(const b of pack.burgs){
    if(!b.i||!alive(b.i)||isIsolatedTribe(b.state||0))continue;
    const market=Markets.ofBurg(b);
    if(!market)continue;
    const seller=Markets.getState(market);
    const income=Math.max(0,(b.treasury||0)+(paid[b.i]||0));
    freeProfit[b.i]=Math.max(0,income-(planned[b.i]||0));
    const extra=freeProfit[b.i]*EXTRA_CONSUMPTION;
    if(extra<0.01)continue;
    for(const category of DEMAND_PRIORITY){
      let room=Math.max(0,people(b.i)*DEMAND_TARGET_FACTORS[category]*(1+WANT_LIMITS[category])-(covers.get(b.i)?.[category]||0));
      let budget=extra*WANT_SHARES[category];
      const offers=options.map.goods.flatMap(g=>{
        const coverage=g.demandCoverage?.[category];
        const item=amounts.get(key(market.i,g.i));
        if(!coverage||!item?.sold||!room)return [];
        const free=Math.max(0,item.sold+item.opening-item.inputs-item.wanted);
        if(free<0.01)return [];
        const costs=terms(seller,b.state||0,g,item.price);
        if(!costs)return [];
        const freight=Trade.getTransport(market,b,g);
        const price=item.price*(1+margin(market,b.state||0))+costs.taxPerUnit+costs.tariffPerUnit+freight;
        if(!Number.isFinite(price)||price<=0)return [];
        return [{item,free,coverage,price,costs,freight}];
      }).sort((a,b)=>a.price/a.coverage-b.price/b.coverage);
      for(const {item,free,coverage,price,costs,freight} of offers){
        const n=Math.floor(100*Math.min(free,room/coverage,budget/price))/100;
        if(!n)continue;
        orders.push({row:[b.i,market.i,item.good,2,n,price,n*costs.taxPerUnit,n*costs.tariffPerUnit,freight],item,units:n,taxState:seller,tariff:costs.tariffPerUnit/item.price});
        budget-=n*price;
        room-=n*coverage;
        item.wanted+=n;
      }
    }
  }
  // Finance public orders from the last closed budget. A department buys in its own territory.
  for(const state of pack.states){
    if(!state.i||state.removed||isIsolatedTribe(state.i))continue;
    const economy=state.economy;
    const collected=Math.max(0,economy.collected||0);
    const available=collected*(1-Corruption.ofState(state,collected)/100);
    const capital=pack.burgs[state.capital];
    if(!capital?.i||capital.removed)continue;
    const provinces=Corruption.getProvinces(state.i);
    for(const expense of EXPENSES){
      if(expense==="military"||!economy.budget[expense])continue;
      const category=expense==="court"?"luxury":expense==="administration"?"utilities":"construction";
      const buyers=expense==="court"||!provinces.length?[{burg:capital,share:1}]:provinces;
      for(const buyer of buyers){
        const burg=buyer.burg?.i&&!buyer.burg.removed?buyer.burg:capital;
        const market=Markets.ofBurg(burg);
        if(!market)continue;
        const seller=Markets.getState(market);
        const target=available*economy.budget[expense]/100;
        // Expand public purchasing gradually from the last realized expense.
        const previous=Math.max(0,economy.spent[expense]||0);
        const funds=Math.min(target,previous+Math.max(0,target-previous)*0.25)*buyer.share;
        const offers=options.map.goods.flatMap(g=>{
          const item=amounts.get(key(market.i,g.i));
          if (!item || !canStock(g.name, state.i)) return [];
          const supplies = expense === "administration" && g.tags?.includes("educational");
          const regalia = expense === "court" && g.tags?.includes("alloy");
          if (!g.demandCoverage?.[category] && !supplies && !regalia) return [];
          const costs=terms(seller,state.i,g,item.price);
          if(!costs)return [];
          const tax=seller===state.i?0:costs.taxPerUnit;
          const c=Trade.getTransport(market,burg,g);
          const p=item.price*(1+Markets.getMarginRate(market))+c+tax;
          const surplus=Math.max(0,item.sold+item.opening-item.inputs-item.wanted);
          if(!surplus||!Number.isFinite(p)||p<=0)return [];
          return [{item,p,c,tax,surplus}];
        });
        const lots=offers.reduce((sum,o)=>sum+o.p*o.surplus,0);
        const share=Math.min(1,funds/(lots||1));
        for(const {item,p,c,tax,surplus} of offers){
          const n=Math.floor(surplus*share*100)/100;
          if(!n)continue;
          const row:Deal=[burg.i!,market.i,item.good,4,n,p,n*tax,0,c];
          expenseByOrder.set(row,expense);
          orders.push({row,item,units:n,taxState:seller,tariff:0});
          item.wanted+=n;
        }
      }
    }
  }
  for(const item of amounts.values())item.available = availableWithRural(item);
  function offersFor(id:number,g:number,item:ReturnType<typeof bucket>) {
    const burg = pack.burgs[id];
    return pack.markets.flatMap(m=>{
       if(m.i===item.market||isIsolatedTribe(Markets.getState(m)))return [];
       const source=amounts.get(key(m.i,g));
       if(!source) return [];
       const free=source.rural+source.opening+source.sold-source.inputs-source.wanted;
       if(free<0.01)return [];
       const taxState=Markets.getState(m);
       const tariff=terms(taxState,burg.state||0,Goods.get(g)!,1)?.tariffPerUnit??"embargo";
       if(tariff==="embargo")return [];
       const carriage=Trade.getTransport(m,burg,Goods.get(g)!);
       if(!Number.isFinite(carriage))return [];
       const tax=Taxes.getSalesTax({state:taxState});
       const cost=source.price*(1+tax+tariff+margin(m,burg.state||0))+carriage;
       const current = (m.goods[g]?.price ?? source.price)*(1+tax+tariff+margin(m,burg.state||0))+carriage;
       const score = importScore(current,burg.state||0,taxState);
       return [{source,taxState,tariff,carriage,cost,tax,free,current,score}];
      }).sort((a,b)=>a.score-b.score || a.current-b.current);
  }

  // Reassign only funded purchases. Shortages are handled separately below.
  const unspent = freeProfit.map(value => Math.max(0,value*(1-EXTRA_CONSUMPTION-INVESTMENT_SHARE)));
  for (const order of orders.slice()) {
    const {row,item,original} = order;
    const [id,m,g,kind,,price,,,freight] = row;
    if (!original || (kind !== 1 && kind !== 2)) continue;
    const buyer = pack.burgs[id].state || 0;
    if (!Taxes.isForeign(buyer,order.taxState)) continue;
    let review = reviewUnits(order.units,true);
    const initial=order.units;
    if (!review) continue;
    const marketPrice = Markets.get(m)?.goods[g]?.price ?? item.price;
    const current = (price-freight)*marketPrice/item.price+freight;
    const oldScore = importScore(current,buyer,order.taxState);
    const field = kind === 1 ? "inputs" : "wanted";
    for (const offer of offersFor(id,g,item)) {
      if (!review || offer.score > oldScore + 1e-9) break;
      const {source,taxState,tariff,carriage,cost,tax,free} = offer;
      if (Math.abs(offer.score-oldScore) < 1e-9 &&
          (!pack.states[buyer].tradePartners?.includes(taxState) || pack.states[buyer].tradePartners?.includes(order.taxState))) continue;
      const premium = Math.max(0,offer.current-current);
      const funded = kind === 2 && premium ? Math.floor((unspent[id] || 0)/premium*100)/100 : review;
      if(agreements && !agreements.has(treatyKey(buyer,taxState)))continue;
      const limit=reviewUnits(initial,pack.states[buyer].tradePartners?.includes(taxState))-(initial-order.units);
      const n = rn(Math.min(review,funded,Math.floor(free*100+1e-8)/100,Math.max(0,limit)),2);
      if (!n) continue;
      if (kind === 2 && premium) unspent[id] -= n*premium;
      const redirected: Deal = [id,source.market,g,kind,n,cost,n*tax*source.price,n*tariff*source.price,carriage];
      redirect(order, redirected);
      order.units = rn(order.units-n,2);
      review = rn(review-n,2);
      item[field] -= n;
      source[field] += n;
      item.available = availableWithRural(item);
      source.available = availableWithRural(source);
      orders.push({row:redirected, units:n, item:source, taxState, tariff});
    }
  }
  if(agreements){
    if(revisions.size){
      updateRoutes();
      options.map.contracts={...(options.map.contracts??book),rows:book.rows};
      Pack.markChanged();
    }
    return;
  }
  // Cover missing inputs first, then household orders, on reachable markets.
  // Split a shortage across buyers by ordered units, carrying the rounding
  // remainder to the next lot. A town's ID must not determine who pays all freight.
  for (const kind of [1, 2] as const) {
    const remaining = new Map<ReturnType<typeof bucket>, number>();
    for(const order of orders.slice()){
      const {row,item,units}=order;
      const [id,,g,k]=row;
      if(k!==kind||!units)continue;
      const field = kind === 1 ? "inputs" : "wanted";
      const pending = remaining.get(item) ?? item[field];
      const missing = item.inputs + (kind === 2 ? item.wanted : 0) - item.available - item.sold;
      if(missing<0.005)continue;
      remaining.set(item, pending - units);
      let needed = rn(Math.min(units, missing * units / pending), 2);
      if (!needed) continue;
      const sources = offersFor(id,g,item);
      // A replacement for household consumption must fit the original order budget.
      // Production inputs still require the physical quantity specified by the recipe.
      let budget = kind === 2 ? needed * row[5] : Infinity;
      if (kind === 2) {
        order.units = rn(order.units - needed, 2);
        item.wanted -= needed;
      }
      for(const {source,taxState,tariff,carriage,cost,tax,free} of sources){
        const affordable = Math.floor(budget / cost * 100 + 1e-8) / 100;
        const n=rn(Math.min(free,needed,affordable),2);
        if(n<=0)continue;
        budget -= n * cost;
        needed = rn(needed - n, 2);
        if (kind === 1) {
          order.units = rn(order.units - n, 2);
          item.inputs -= n;
        }
        source[field]+=n;
        source.available = availableWithRural(source);
        orders.push({row:[id,source.market,g,k,n,cost,n*tax*source.price,n*tariff*source.price,carriage],units:n,item:source,taxState,tariff});
      }
    }
  }

 }
 const links=new Map<string,{line:Line;share:number;capacity:number}[]>();
 function consumers(id:number,input:number){
   const code=key(id,input);
   let result=links.get(code);
   if(result)return result;
   // Old saves only identify the town buying each input. Apportion it by recipe.
   const weights=(book.towns[id]?.production??[]).map(([g,u])=>({
     g,u,weight:Math.max(0,...(Goods.get(g)?.recipes??[]).map(r=>r[input]||0))*u
   })).filter(x=>x.weight>0);
   // Leather for a manuscript cannot also supply boots. Paper covers the other copies.
   if(input===leather?.i&&books&&paper){
     const copies=weights.find(w=>w.g===books.i);
     if(copies){
       const totalLeather=used(id,input);
       copies.weight=Math.min(totalLeather,Math.max(0,copies.u-used(id,paper.i)));
       const others=weights.filter(w=>w!==copies);
       const total=others.reduce((sum,w)=>sum+w.weight,0);
       for(const w of others)w.weight*=Math.max(0,totalLeather-copies.weight)/(total||1);
     }
   }
   const total=weights.reduce((sum,w)=>sum+w.weight,0);
   result=weights.filter(w=>w.weight>1e-8).map(({g,u,weight})=>({line:line(id,g),share:weight/total,capacity:u*productionScale(id)}));
   links.set(code,result);
   return result;
 }
 // Only output not already sold or kept can have been used by another local workshop.
 for(const [id,,g,k,u] of book.rows)if(alive(id)&&(k===0||k===3||k===DEAL_KINDS.surplus))line(id,g).external+=u;
 for(const {row:[id,,g,k],units} of orders)if(k===0||k===3||k===DEAL_KINDS.surplus)line(id,g).ordered+=units;
 for(const [id,town] of Object.entries(book.towns))if(alive(+id)){
   for(const [g,u] of town.production){
     const plant=line(+id,g);
     plant.internal=Math.max(0,u-plant.external)*productionScale(+id);
   }
 }
 function utilization(id:number,input:number){
   const parts=consumers(id,input);
   if(!parts.length)return 1;
   return parts.reduce((sum,p)=>sum+(p.capacity?p.share*Math.min(1,output(id,p.line)/p.capacity):0),0);
 }
 function output(id:number,plant:Line):number{
   if(plant.output!==undefined)return plant.output;
   // A custom circular recipe cannot create its own demand.
   plant.output=plant.ordered*plant.load;
   if(plant.internal)plant.output+=rn(plant.internal*utilization(id,plant.good),8);
   return plant.output;
 }
 function constrain(id:number,plant:Line,load:number){
   if(plant.load<=load)return;
   plant.load=load;
   if(plant.internal)for(const p of consumers(id,plant.good))constrain(id,p.line,load);
 }
 for(const code of blockedInputs){
    const [id,g]=code.split("/").map(Number);
    for(const share of consumers(id,g))constrain(id,share.line,0);
 }
 function quantity(id:number,g:number,k:number,u:number){
   if(k===1)return rn(rn(u*utilization(id,g),8),2);
   return rn(u*(k===0||k===3||k===DEAL_KINDS.surplus?line(id,g).load:1),2);
 }
 for(let pass=0;;pass++){
   for(const town of lines.values())for(const plant of town.values())plant.output=undefined;
   for(const item of amounts.values()){item.sold=0;item.inputs=0}
   for(const {row:[id,,g,k],units,item} of orders){
     if(k===0)item.sold+=quantity(id,g,k,units);
     if(k===1)item.inputs+=quantity(id,g,k,units);
   }
   const limits=new Map<Line,{id:number;load:number}>();
   for(const {row:[id,,g,k],units,item} of orders){
     if(k!==1||!units||!item.inputs)continue;
     const supply=Math.max(0,item.available+item.sold);
     if(supply+0.005>=item.inputs)continue;
     const used=quantity(id,g,k,units);
     if(!used)continue;
     const scale=Math.floor(used*supply/item.inputs*100+1e-7)/100/used;
     for(const p of consumers(id,g)){
       const load=p.line.load*scale;
       if(load<(limits.get(p.line)?.load??1))limits.set(p.line,{id,load});
     }
   }
   if(!limits.size)break;
   if(pass>100)throw Error("Не удалось согласовать поставки сырья");
   for(const [plant,{id,load}] of limits)constrain(id,plant,load);
 }
 if (month) {
  // Require a completed month of real sales. Private buyers do not justify expansion.
  const sold = new Set<number>(), unsold = new Set<number>();
  if ((options.map.economyMonth ?? 1) > 1) for (const [id,,,kind] of pack.deals) {
    if (kind === 0) sold.add(id);
    if (kind === DEAL_KINDS.surplus) unsold.add(id);
  }
  for (const {row:[id,,g,k]} of orders) {
    if ((k === 0 && line(id,g).load < 1) || k === DEAL_KINDS.surplus) unsold.add(id);
  }
  const building = options.map.goods.filter(g => ["Tools", "Wood", "Stone"].includes(g.name));
  for (const id of sold) {
    const town = book.towns[id], burg = pack.burgs[id];
    if (!town?.production.length || !alive(id) || unsold.has(id) || !freeProfit[id] || isIsolatedTribe(burg.state || 0)) continue;
    const home = Markets.ofBurg(burg);
    if (!home) continue;
    const seller = Markets.getState(home);
    const units = town.production.reduce((sum,[,n]) => sum+n, 0) * scale[id];
    const value = burg.product || 0;
    if (!units || value <= 0) continue;
    const capacity = town.expansion || 0;
    const room = people(id)/units - capacity;
    // Labour limits additional output to one unit per 1,000 residents.
    if (room <= 0 || !building.length) continue;
    // Price the original capacity from the current net product, excluding past expansion.
    capitalCost[id] = EQUIPMENT_MONTHS * value / (1 + capacity);
    investmentBudget[id] = Math.min(Math.min(freeProfit[id], value) * INVESTMENT_SHARE, room * capitalCost[id]);
    const budget = investmentBudget[id] / building.length;
    for (const good of building) {
      if (town.production.some(([g]) => g === good.i)) continue;
      const item = amounts.get(key(home.i,good.i));
      if (!item) continue;
      const spare = item.opening + item.rural + item.sold - item.inputs - item.wanted;
      if (spare < 0.01) continue;
      const policy = terms(seller,burg.state || 0,good,1);
      if (!policy) continue;
      const freight = Trade.getTransport(home,burg,good);
      const price = item.price*(1+margin(home,burg.state||0)+policy.taxPerUnit+policy.tariffPerUnit)+freight;
      if (!Number.isFinite(price) || price <= 0) continue;
      const n = Math.floor(Math.min(spare,budget/price)*100)/100;
      if (!n) continue;
      const row:Deal = [id,home.i,good.i,DEAL_KINDS.investment,n,price,0,0,freight];
      orders.push({row,item,units:n,taxState:seller,tariff:policy.tariffPerUnit});
      item.wanted += n;
    }
  }
 }
 const changed=new Set<number>();
 const goods=new Map<number,Record<number,{stock:number;price:number}>>();
 for(const m of pack.markets)goods.set(m.i,{...(openings.get(m.i)??m.goods)});
 for(const [k,item] of amounts){
  const {market:m,good:g,sold,inputs,wanted,price}=item;
  // Deliver only what the final workshop loads and household orders require.
  if (month) item.available = availableWithRural(item);
  const left=Math.max(0,item.available+sold-inputs);
  item.factor=wanted?Math.min(1,left/wanted):1;
  const demand=inputs+wanted;
  const stock=rn(left-wanted*item.factor,2);
  if(!month&&Math.abs(stock-item.opening)<0.005){
    item.price=price;
    continue;
  }
  const change=month?demand-(item.available-item.opening)-sold:item.opening-stock;
  const pressure=change/(1+Math.abs(change)+demand+sold);
  const last=(openings.get(m)??Markets.get(m)?.goods)?.[g]?.price??price;
  const anchor=options.map.priceAnchors?.[k]??price;
  const next=month?last+0.15*(anchor*(1+pressure*0.15)-last):last*(1+0.15*pressure);
  item.price=rn(Math.max(0.01,next),4);
  goods.get(m)![g]={stock,price:item.price};
 }
 // Round the remaining physical quantity only after posting each executed lot.
 for(const item of amounts.values())if(month)goods.get(item.market)![item.good].stock=rn(Math.max(0,item.available+item.sold-item.inputs),2);
 const deals:Deal[]=[];
 const expenses=new Map<number,ReturnType<typeof noExpenses>>();
 const rural=new Map<number,import("@/types/economy").RuralDay>();

 const existingTowns=new Set(base?.rows.map(d=>d[0]));
 if(base&&book.baseline){
   // Reapply all pending edits against the same period, even after an out-of-order deletion.
   for(const {id,population,...fields} of base.burgs)if(alive(id)&&existingTowns.has(id)){
     const previous=pack.burgs[id];
     if(previous.product!==fields.product||previous.treasury!==fields.treasury)changed.add(id);
   }
 }
 if(edit)changed.add(edit);
 for(const id of book.edited??[])changed.add(id);
 for(const d of base?.rows??[])if(book.edited?.includes(d[0]))changed.add(Markets.get(d[1])!.centerBurgId);
 for(const d of base?.rows??[])if(d[0]===removed)changed.add(Markets.get(d[1])!.centerBurgId);
 const deliveries: {sale: Deal; tariff: number}[] = [];
 function postSale(deal: Deal) {
   const [id, m, , , units, price, tax, duty] = deal;
   const net = units * price - tax - duty;
   deals.push(deal);
   product[id] += net;
   cash[id] += net;
   cash[Markets.get(m)!.centerBurgId] += Deals.getMargin(deal);
 }
 const consumption:Deal[]=[];
 const product: number[]=[],cash:number[]=[],poll:number[]=[],shares:number[]=[];
 for(const b of pack.burgs)if(b.i&&alive(b.i)){
  const id=b.i;
  poll[id]=isIsolatedTribe(b.state||0)?0:rn(Taxes.getPollTaxDue(b.state||0,people(id)),2);
  cash[id]=(b.adjustments||[]).reduce((s,a)=>s+a.value,0)-poll[id];
  shares[id]=product[id]=0;
 }
 for(const m of pack.markets)cash[m.centerBurgId]+=(month?0:m.rural?.margin||0)-(m.feePaid||0);
 for(const {row,item,units,taxState,tariff} of orders){
  const [id,m,g,k,u,p,t,r,c]=row;
  let n=k===2||k===4||k===DEAL_KINDS.investment?rn(units*item.factor,2):quantity(id,g,k,units);
  if(month&&(k===2||k===4||k===DEAL_KINDS.investment)){
    const row=goods.get(m)![g];
    n=Math.min(n,row.stock);
    row.stock=rn(row.stock-n,2);
  }
  if(!n&&u){changed.add(id);changed.add(Markets.get(m)!.centerBurgId)}
  if(!n)continue;
  if (k === DEAL_KINDS.surplus) {
    postSale(n === u ? row : [id, m, g, k, n, p, rn(t*n/u, 2), 0, 0]);
    continue;
  }
  const ratio=item.price/(book.prices[key(m,g)]||item.price);
  // Delivery is a separate fee. Only the commodity follows the market price.
  const freight=k===0?-c:c;
  const price=rn(Math.max(0,(p-freight)*ratio+freight),4);
  const rate=Taxes.getSalesTax({state:taxState});
  // Contract purchase prices include tax and freight. Recover the taxable base once.
  const market=Markets.get(m)!;
  const spread=month && k!==4 ? margin(market,pack.burgs[id].state||0) : row[9]??Markets.getMarginRate(market);
  const net=k===0?price:Math.max(0,price-c)/(1+spread+rate+tariff);
  const tax=k===4&&month?rn(t*n/u*ratio,2):month&&k!==3?rn(n*net*rate,2):rn(t*n/u*ratio,2);
  const duty=month&&k!==3&&k!==4?rn(n*net*tariff,2):rn(r*n/u*ratio,2);

  const deal:Deal=!month&&n===u&&ratio===1?row:[id,m,g,k,n,price,tax,duty,c];
  if(deal!==row && spread!==Markets.getMarginRate(market))deal[9]=spread;
  if(deal!==row||id===edit||!existingTowns.has(id)){
    changed.add(id);
    changed.add(Markets.get(m)!.centerBurgId);
  }
  if(month&&(k===2||k===DEAL_KINDS.investment)){consumption.push(deal);continue}
  if (k === 0) {
    if (month) deliveries.push({sale: deal, tariff});
    else postSale(deal);
    continue;
  }
  deals.push(deal);
  if(k===4){
    const state=pack.burgs[id].state||0;
    const category=expenseByOrder.get(row);
    if(category){
      const spent=expenses.get(state)??noExpenses();
      spent[category]+=n*price;
      expenses.set(state,spent);
    }
  }
  const profit=k===1?-n*deal[5]:0;
  product[id]+=profit;
  cash[id]+=profit-(k===2||k===DEAL_KINDS.investment?n*price:0);
  cash[Markets.get(m)!.centerBurgId]+=Deals.getMargin(deal);
 }
 if (month) {
  // Rural work outside the market (repairs, building and local services).
  // Value one basic civilian basket at reference prices, independent of last month's sales.
  const basket = getNeedsCost(options.map.goods, ["food", "utilities", "construction"]);
  for(const market of pack.markets){
    const rate=Markets.getMarginRate(market);
    const day:import("@/types/economy").RuralDay={earned:0,spent:0,bought:[],kept:[],margin:0};
    day.localIncome = rn((ruralPeople.get(market.i) || 0) * basket, 2);
    const candidates=[];
    for(const item of amounts.values()){
      if(item.market!==market.i)continue;
      const {price,good,opening,rural:output,available}=item;
      const supplied=rn(available-opening,2);
      day.earned+=supplied*price*(1-rate);
      day.margin!+=supplied*price*rate;
      if(output>supplied)day.kept!.push([good,rn(output-supplied,2)]);
      const row=goods.get(market.i)![good];
      const type = Goods.get(good);
      if (!row.stock || !type || !ruralPurchase(type.name, Markets.getState(market))) continue;
      if (!Object.values(type.demandCoverage ?? {}).some(Boolean)) continue;
      const reserve = Math.max(book.stocks[key(market.i,good)] || 0, item.inputs + item.wanted - item.sold - output);
      const free = rn(row.stock - reserve, 2);
      if (free > 0) candidates.push({row,good,price,free});
    }
    // Scale rural quantities to earned cash. Stock already reserved for the next orders stays put.
    const asking=candidates.reduce((a,x)=>a+x.free*x.price*(1+rate),0);
    const income = day.earned + day.localIncome;
    const fraction=Math.min(1,income/(asking||1));
    for(const {row,good,price,free} of candidates){
      const qty=Math.floor(free*fraction*100 + 1e-8)/100;
      if(qty<=0)continue;
      row.stock=rn(row.stock-qty,2);
      day.spent+=qty*price*(1+rate);
      day.margin!+=qty*price*rate;
      day.bought.push([good,qty]);
    }
    const due=ruralTaxes.get(market.i);
    if(due){
      const owed=[...due.values()].reduce((a,b)=>a+b,0);
      const share=Math.min(1,Math.max(0,income-day.spent)/owed);
      day.pollTax=[...due].map(([id,tax])=>[id,rn(tax,2),rn(tax*share,2)]);
    }
    day.spent=rn(day.spent,2);
    day.earned=rn(day.earned,2);
    day.margin=rn(day.margin!,2);
    cash[market.centerBurgId]+=day.margin;
    rural.set(market.i,day);
  }
  // Real orders take current deliveries first, even if an old warehouse is full.
  // Neither unsold inventory nor the fallback price enters the buyer selection.
  for (const {sale, tariff} of deliveries) {
    const [id, m, g, , units, price] = sale;
    const item = bucket(m, g);
    const stock = goods.get(m)![g];
    const state = pack.burgs[id].state || 0;
    const free = Math.max(0, stock.stock - item.opening);
    const excess = rn(units * Math.min(1, free / item.sold), 2);
    item.sold = rn(item.sold - units, 2);
    stock.stock = rn(stock.stock - excess, 2);
    const regular = rn(units - excess, 2);
    if (regular) {
      sale[4] = regular;
      sale[6] = rn(regular * price * Taxes.getSalesTax({state}), 2);
      sale[7] = rn(regular * price * tariff, 2);
      postSale(sale);
    }
    if (excess && isIsolatedTribe(state)) {
      deals.push([id, m, g, DEAL_KINDS.kept, excess, 0, 0, 0, 0]);
    } else if (excess) {
      postSale(surplusSale(id, m, g, excess));
    }
  }
 }
 for(const [id,{partner,share}] of Object.entries(book.towns))if(alive(+id)&&partner&&alive(partner)){
   // An informal group can distribute only its current surplus, even with multiple dependants.
   const donor=pack.burgs[partner],recipient=pack.burgs[+id];
   if(month&&(!decentralized(donor.state||0)||donor.state!==recipient.state||
     Markets.ofBurg(donor)!==Markets.ofBurg(recipient)))continue;
   const available=Math.floor(Math.max(0,cash[partner]+shares[partner])*100+1e-7)/100;
   const paid=month?Math.min(share,available):share;
   shares[+id]+=paid;
   shares[partner]-=paid;
 }
 if(month){
  // Settle food and other household purchases from actual disposable income.
  for(const d of consumption){
   const [id,m,g,,n,p]=d;
   const investing = d[3] === DEAL_KINDS.investment;
   const limit = investing ? investmentBudget[id]-(invested[id]||0) : Infinity;
   const funds = Math.max(0, Math.min(limit,cash[id]+shares[id]));
   const paid=p>0?Math.min(n,Math.floor(funds*100/p)/100):n;
   if (investing && paid) invested[id]=(invested[id]||0)+paid*p;
   const row=goods.get(m)![g];
   row.stock=rn(row.stock+n-paid,2);
   if(!paid)continue;
   d[4]=paid;
   d[6]=rn(d[6]*paid/n,2);
   d[7]=rn(d[7]*paid/n,2);
   cash[id]-=paid*p;
   cash[Markets.get(m)!.centerBurgId]+=Deals.getMargin(d);
   deals.push(d);
  }

 }
 for(const rows of goods.values())for(const row of Object.values(rows)){
   if(!Number.isFinite(row.stock)||row.stock<0||!Number.isFinite(row.price)||row.price<0)throw Error("Некорректный остаток или цена");
 }
 if(deals.some(d=>!d.every(Number.isFinite)||d[4]<=0))throw Error("Некорректная сделка");
 for(const n of [...cash,...product])if(n!==undefined&&!Number.isFinite(n))throw Error("Ошибка расчёта баланса");
 if(preview!==undefined){
   const proposal=deals.filter(d=>d[0]===preview);
   const production=book.towns[preview].production.map(([g]):[number,number]=>[g,rn(output(preview,line(preview,g)),2)]);
   return {deals:proposal,production,product:rn(product[preview],2),treasury:rn(cash[preview]+shares[preview],2),apply:commit};
 }
 commit();
 function commit(){
 for(const m of pack.markets){
   m.goods=goods.get(m.i)!;
   if(month)m.rural=rural.get(m.i);
 }
 if(month)for(const state of pack.states){
   if(!state.i||state.removed)continue;
   const spent=expenses.get(state.i)||noExpenses();
   for(const category of EXPENSES)spent[category]=rn(spent[category],2);
   state.economy.spent=spent;
 }
 for(const b of pack.burgs)if(b.i&&alive(b.i)){
   const id=b.i;
   if(!month&&!changed.has(id)&&Math.abs(shares[id]-(b.informalBalance||0))<0.005)continue;
   const town=book.towns[id];
   if(town&&(town.production.length||book.edited?.includes(id)))b.production=town.production.map(([g])=>[g,rn(output(id,line(id,g)),2)]);
   b.product=rn(product[id],2);
   b.treasury=rn(cash[id]+shares[id],2);
   b.pollTaxPaid=poll[id];
   if(shares[id]||b.informalBalance)b.informalBalance=rn(shares[id],2);
 }
 pack.deals=deals;
 if(month){
  book.towns = {...book.towns};
  invested.forEach((amount,id) => {
    const town = book.towns[id];
    book.towns[id] = {...town, expansion:(town.expansion || 0)+amount/capitalCost[id]};
  });
  updateRoutes();
  for(const id of Object.keys(book.towns))if(!alive(+id))delete book.towns[+id];
  delete book.baseline;
  delete book.previous;
  delete book.edited;
 }else if(!book.baseline){
  book.previous=options.map.contracts;
  book.baseline=base;
 }
 options.map.contracts=book;
 if(month){
  options.map.priceAnchors??=book.prices;
  options.map.economyMonth=(options.map.economyMonth??1)+1;
 }
 Pack.markChanged();
 Taxes.collect();
 }
}

