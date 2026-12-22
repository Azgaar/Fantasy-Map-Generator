import Alea from "alea";
import {planIntegration} from "./period";
import type { Burg } from "@/model/political/burgs-generator";
import { Goods } from "./goods-generator";
import type { Market, Deal, BurgProduction } from "@/types/economy";
import { rn } from "@/utils/number-utils";
import { canProduce, decentralized, dedicatedWorkshop, isAurora, isIsolatedTribe } from "./aurora";
import { Markets } from "./markets-generator";
import { Output } from "./output";
import { Production } from "./production-generator";
import { Prosperity } from "./prosperity";
import { Taxes } from "./taxes";
import { Trade } from "./trade";

export function unavailable(b: Burg): string {
  if (b.removed || !b.i || !b.population) return "Нужно поселение с населением.";
  if (isIsolatedTribe(b.state || 0)) return "Поселение ведёт изолированное хозяйство.";
  if (!Markets.ofBurg(b)) return "Сначала присоедините ячейку к рынку.";
  if (b.integrated || b.production?.length || pack.deals.some(d => d[0] === b.i))
    return "Город уже участвует в экономике.";
  return "";
}

function candidates(b: Burg, market: Market, manual=false) {
  const cells = [b.cell, ...pack.cells.c[b.cell]];
  const resources = new Set(cells.map(i => pack.cells.good[i]));
  const peers = pack.burgs.filter(p => p.i && !p.removed && p.i !== b.i && !p.integrated);
  const local = peers.filter(p => p.state === b.state);
  const demand = new Map<number, number>();
  for (const [, id, good, kind, amount] of pack.deals)
    if (id === market.i && (kind === 1 || kind === 2)) demand.set(good, (demand.get(good) || 0) + amount);

  return options.map.goods.flatMap(g => {
    const rules = g.integration;
    if ((!manual && rules?.automatic === false) || (rules?.states && !rules.states.includes(b.state || 0))) return [];
    if (isAurora() && !canProduce(g.name, b.state || 0)) return [];
    if (!manual && b.productionGoods && !b.productionGoods.includes(g.i)) return [];
    const deposit = pack.cells.good[b.cell] === g.i;
    if (!deposit && !g.recipes?.length) return [];
    const productivity = Output.getModifiers(g, b.cell);
    if (!productivity) return [];

    const makers = peers.filter(p => (p.workshops ?? p.production)?.some(([id, n]) => id === g.i && n > 0));
    const native = makers.filter(p => p.state === b.state);
    // Never propagate a rare industry through a chain of newly integrated towns.
    // Rural deposits count even when there is no town on them.
    const sites = deposit ? pack.cells.i.filter(i => pack.cells.good[i] === g.i) : [];
    const regions = deposit ? Array.from(sites, i => pack.cells.state[i]) : makers.map(p => p.state);
    const limit = deposit ? pack.states.filter(s => s.i && !s.removed).length : Math.ceil(peers.length / 100);
    const scarce = regions.length <= limit || new Set(regions).size <= 2;
    const adjacent = native.some(p => cells.includes(p.cell));
    if ((rules?.local ?? (scarce || dedicatedWorkshop(g.name))) && !adjacent) return [];

    if (!deposit && native.length > 1 && native.every(p => p.port) && !b.port) return [];
    const inputs = g.recipes?.some(recipe => Object.keys(recipe).some(id => resources.has(+id)));
    const orders = demand.get(g.i) || 0;
    // A region without workshops may start a common craft from local inputs.
    if (!native.length && !deposit && !rules?.states && !(inputs && orders)) return [];
    const stock = market.goods[g.i]?.stock || 0;
    const tradition = native.length / Math.max(1, local.length);
    const weight =
      productivity * (1 + tradition) * (1 + orders / (1 + stock + orders)) * (adjacent || inputs || deposit ? 2 : 1);
    return [{ id: g.i, weight }];
  });
}

export function previewIntegration(id: number, variant=0) {
  const original = pack;
  const source = pack.burgs[id];
  const reason = unavailable(source);
  if (reason) throw Error(reason);
  const market = Markets.ofBurg(source)!;
  const random=Alea([options.map.seed,source.cell,source.population,source.type,variant].join("/"));
  const choices = candidates(source, market);
  const informal = decentralized(source.state || 0);
  const count = Math.min(
    choices.length,
    informal ? 1 : Math.max(1, Math.ceil(Math.log2(1 + Production.getWorkers(source))))
  );
  const partner = informal && !source.productionGoods?.length ? Production.localPartner(source) : undefined;
  function trial(shared = false, size = count) {
    const plan = shared
      ? []
      : choices
          .map(c => ({ ...c, key: -Math.log(random()) / c.weight }))
          .sort((a, b) => a.key - b.key)
          .slice(0, size)
          .map(c => c.id);
    const burg: Burg = { ...source, integrated: true, productionGoods: plan, workshops: plan.map(i => [i, 1]) };
    const draft = {
      ...original,
      burgs: original.burgs.slice(),
      markets: structuredClone(original.markets),
      deals: original.deals.slice()
    };
    for (const m of draft.markets) draft.burgs[m.centerBurgId] = { ...original.burgs[m.centerBurgId] };
    if (shared && partner) {
      burg.informalPartner = partner.i;
      draft.burgs[partner.i!] = { ...partner };
    }
    draft.burgs[id] = burg;
    try {
      globalThis.pack = draft;
      Markets.sync();
      Trade.integrate(() => Production.integrate(burg, Markets.ofBurg(burg)!));
    } finally {
      globalThis.pack = original;
      Markets.sync();
    }
    const deals = draft.deals.slice(original.deals.length).filter(d => d[4] > 0);
    for (const d of deals) for (let i = 4; i <= 8; i++) d[i] = rn(d[i]!, i === 5 || i === 8 ? 4 : 2);
    const proposal = isAurora() ? planIntegration(id,deals,burg.production||[],burg.informalPartner,burg.informalBalance) : undefined;
    if (proposal) {
      burg.treasury=proposal.treasury;
      burg.product=proposal.product;
      burg.production=proposal.production;
    }
    return { burg, draft, deals, proposal };
  }

  let best = trial();
  function consider(alt: ReturnType<typeof trial>) {
    if (alt.deals.length && (!best.deals.length || (alt.burg.treasury ?? -Infinity) > (best.burg.treasury ?? -Infinity))) best = alt;
  }
  if (partner && random()<0.5) consider(trial(true));
  for (let i=0; i<6 && choices.length && (!best.deals.length || (best.burg.treasury??0)<=0); i++) {
    consider(trial(false, Math.max(1,count-Math.floor(i/2))));
  }
  if (partner && (best.burg.treasury??0)<=0) consider(trial(true));
  const { burg, draft, deals, proposal } = best;
  // Do not turn untested candidates into a standing production order.
  burg.productionGoods = burg.production?.map(([good]) => good) ?? [];
  const touched = new Set(deals.map(d => d[1]));
  const linked = draft.markets.filter(m => touched.has(m.i));
  const oldDeals = original.deals;
  const population = source.population;
  const cell = source.cell;
  function apply() {
    if (pack !== original || oldDeals !== pack.deals || source.population !== population || source.cell !== cell || unavailable(source))
      throw Error("Обновите предварительный расчёт.");
    if (!deals.length && !burg.production?.length) throw Error("Нет доступных сделок или производства.");
    if(proposal){
      proposal.apply();
      source.integrated=true;
      source.productionGoods=burg.productionGoods;
      source.workshops=burg.production?.slice();
      source.informalPartner=burg.informalPartner;
      return;
    }
    Object.assign(source, burg);
    if (burg.informalPartner) Object.assign(pack.burgs[burg.informalPartner], draft.burgs[burg.informalPartner]);
    for (const m of linked) {
      const current = Markets.get(m.i)!;
      for (const [, mid, g] of deals) if (mid === m.i) current.goods[g] = m.goods[g];
      current.rural = m.rural;
      const center = pack.burgs[m.centerBurgId];
      center.treasury = rn(draft.burgs[m.centerBurgId].treasury || 0, 2);
    }
    pack.deals = oldDeals.concat(deals);
    Taxes.collect();
    for (const b of [source, ...linked.map(m => pack.burgs[m.centerBurgId])]) {
      const living = Prosperity.getBurg(b.i!);
      if (living && pack.cells.prosperity)
        pack.cells.prosperity[b.cell] = Math.max(1, Math.round(living.prosperity * 100));
    }
  }
  return { burg, deals:proposal?.deals??deals, linked, apply, market, choices };
}

export function workshopOptions(b: Burg) {
  const market=Markets.ofBurg(b);
  if (!market || isIsolatedTribe(b.state||0)) return [];
  return candidates(b,market,true).map(c=>c.id);
}

// A saved deal identifies the input, not its workshop. Use the same recipe
// weights as period.consumers to release only the edited workshop's share.
export function previewWorkshops(id:number, plan:BurgProduction) {
  const b=pack.burgs[id], state=b.state||0, old=b.production??[];
  const population=b.population, cell=b.cell;
  if(!Markets.ofBurg(b)||isIsolatedTribe(state))throw Error("Нет доступного рынка.");
  const allowed=new Set(workshopOptions(b));
  const next=new Map(plan);
  if(next.size!==plan.length)throw Error("Объедините одинаковые товары в одну строку.");
  for(const [g,n] of plan){
    if(!Number.isSafeInteger(Math.round(n*100))||n<=0||rn(n,2)!==n)throw Error("Укажите положительный объём с точностью до 0,01.");
    if(!allowed.has(g) && n>(old.find(r=>r[0]===g)?.[1]??0))throw Error("Производство недоступно в этой местности.");
  }
  const changed=new Set([...old,...plan].filter(([g])=>next.get(g)!==old.find(r=>r[0]===g)?.[1]).map(r=>r[0]));
  if(!changed.size)throw Error("Измените товар или объём.");
  const original=pack.deals, local=original.filter(d=>d[0]===id);
  const rows:Deal[]=[];
  const balance=new Map<string,number>();
  const key=(m:number,g:number)=>m+"/"+g;
  function adjust([,m,g,k,n]:Deal,sign:number){
    if(k!==0&&k!==1)return;
    const code=key(m,g);
    balance.set(code,(balance.get(code)??0)+sign*(k===0?n:-n));
  }
  for(const d of local){
    const [,,g,k,u]=d;
    if(changed.has(g)&&(k===0||k===3||k===5)){adjust(d,-1);continue}
    if(k!==1){rows.push(d);continue}
    let total=0,release=0;
    for(const [out,n] of old){
      const weight=n*Math.max(0,...(Goods.get(out)?.recipes??[]).map(r=>r[g]||0));
      total+=weight;
      if(changed.has(out))release+=weight;
    }
    if(!release && plan.length){rows.push(d);continue}
    adjust(d,-1);
    const left=plan.length&&total?rn(u*(1-release/total),2):0;
    if(left){
      const kept:Deal=[...d];
      kept[4]=left;
      kept[6]=rn(d[6]*left/u,2);
      kept[7]=rn(d[7]*left/u,2);
      rows.push(kept);
      adjust(kept,1);
    }
  }
  const terms=Trade.getTradeTerms();
  function offers(g:number,sale:boolean){
    const good=Goods.get(g)!;
    return pack.markets.flatMap(m=>{
      const item=m.goods[g];
      if(!item?.price)return [];
      const other=Markets.getState(m);
      const policy=terms(sale?state:other,sale?other:state,good,1);
      if(!policy)return [];
      const freight=Trade.getTransport(m,b,good);
      const rate=Markets.getMarginRate(m)*(pack.states[state]?.tradePartners?.includes(other)?0.75:1);
      const tax=policy.taxPerUnit,duty=policy.tariffPerUnit;
      const price=sale?item.price*(1-rate)-freight:item.price*(1+rate+tax+duty)+freight;
      if(!Number.isFinite(price)||price<=0)return [];
      const score=sale?-price*(1-tax-duty):price;
      const stock=rn(item.stock+(balance.get(key(m.i,g))??0),2);
      return [{m,price,score,tax,duty,stock,freight,rate,base:item.price}];
    }).sort((a,b)=>a.score-b.score);
  }
  function lot(g:number,k:0|1,n:number,o:ReturnType<typeof offers>[number]):Deal{
    const sum=n*(k===0?o.price:o.base);
    const d:Deal=[id,o.m.i,g,k,n,o.price,rn(sum*o.tax,2),rn(sum*o.duty,2),o.freight];
    if(o.rate!==Markets.getMarginRate(o.m))d[9]=o.rate;
    return d;
  }
  for(const [g,n] of plan){
    if(!changed.has(g))continue;
    const good=Goods.get(g)!;
    if(pack.cells.good[b.cell]!==g){
      const choices=(good.recipes??[]).flatMap(recipe=>{
        const inputs:Deal[]=[];
        for(const [input,amount] of Object.entries(recipe)){
          let needed=rn(n*amount,2);
          if(!needed)return [];
          for(const o of offers(+input,false)){
            if(o.stock<=0)continue;
            const qty=Math.min(needed,o.stock);
            inputs.push(lot(+input,1,qty,o));
            needed=rn(needed-qty,2);
            if(!needed)break;
          }
          if(needed)return [];
        }
        return [{inputs,cost:inputs.reduce((v,d)=>v+d[4]*d[5],0)}];
      }).sort((a,b)=>a.cost-b.cost);
      if(!choices.length)throw Error(good.name+": недостаточно доступного сырья. Уменьшите объём.");
      for(const d of choices[0].inputs){rows.push(d);adjust(d,1)}
    }
    const buyer=offers(g,true)[0];
    if(!buyer)throw Error(good.name+": нет доступного рынка.");
    const sale=lot(g,0,n,buyer);
    rows.push(sale);
    adjust(sale,1);
  }
  const preview=planIntegration(id,rows,plan,b.informalPartner,b.informalBalance,true)!;
  if(plan.some(([g,n])=>!preview.production.some(([i,u])=>i===g&&n===u)))throw Error("Не хватает сырья для заданного объёма.");
  return {preview,apply(){
    if(pack.deals!==original||b.removed||pack.burgs[id]!==b||b.population!==population||b.cell!==cell)throw Error("Обновите расчёт.");
    preview.apply();
    b.production=preview.production;
    b.productionGoods=plan.map(r=>r[0]);
    b.workshops=plan.map(([g,u])=>[g,u]);
  }};
}
