import { Goods } from "@/model/economy/goods-generator";
import { previewIntegration, previewWorkshops, workshopOptions } from "@/model/economy/integration";
import { Markets } from "@/model/economy/markets-generator";
import { Layers } from "@/renderers/layers";
import { refreshEditors } from "@/ui/dialog/dialog-helpers";
import { rn } from "@/utils/number-utils";
import { escapeHtml } from "@/utils/string-utils";

export function openIntegration(id: number, refresh: () => void) {
  const box = document.createElement("dialog");
  box.style.cssText =
    "width:min(35em,85vw);max-height:80vh;padding:1.2em;border:1px solid #866779;border-radius:6px;color:#333;background:#faf9f7;line-height:1.55";
  box.innerHTML =
    '<div></div><p role="status"></p><footer style="display:flex;gap:.5em;justify-content:end"><button>Заново</button><button>Отмена</button><button>Применить</button></footer>';
  const content = box.querySelector("div")!;
  const status = box.querySelector("p")!;
  const [again, cancel, apply] = box.querySelectorAll("button");
  const name = (g: number) => escapeHtml(Goods.get(g)?.name ?? String(g));
  let variant=0;
  function generate() {
    apply.disabled = true;
    status.textContent = "";
    try {
      const { burg, market, deals, linked, apply: commit } = previewIntegration(id,variant++);
      const partner = burg.informalPartner && pack.burgs[burg.informalPartner];
      const production = burg.production?.map(([g, n]) => `${name(g)} × ${n}`).join(", ");
      const sales = deals.filter(d => d[3] === 0).reduce((s, d) => s + d[4] * d[5], 0);
      const expenses = deals.filter(d => d[3] === 1 || d[3] === 2).reduce((s, d) => s + d[4] * d[5], 0);
      content.innerHTML = `<strong style="font-size:1.2em">Интеграция · ${escapeHtml(burg.name ?? "")}</strong>
        <div>${escapeHtml(pack.states[burg.state || 0].name ?? "")} · Рынок ${escapeHtml(Markets.getName(market))}</div>
        <p><b>Производство</b> · ${production || "нет"}</p>
        ${partner ? `<p>Доля местной группы от города ${escapeHtml(partner.name ?? "")} · +${burg.informalBalance}. Его баланс уменьшится на эту сумму. При полной регенерации партнёр и доля могут измениться.</p>` : ""}
        <b>Сделки по рынкам</b>
        ${linked
          .map(
            m =>
              `<div>${escapeHtml(Markets.getName(m))} · ${deals
                .filter(d => d[1] === m.i)
                .map(d => `${["продажа", "сырьё", "потребление", "оставлено", "заказ"][d[3]]} ${name(d[2])} × ${d[4]}`)
                .join(", ")}</div>`
          )
          .join("")}
        <hr>Продажи +${rn(sales, 2)} · Закупки −${rn(expenses, 2)} · Подушный налог −${burg.pollTaxPaid}
        <div><b>Баланс за игровой месяц · ${burg.treasury}</b></div>`;
      apply.disabled = !deals.length && !production;
      if (apply.disabled) status.textContent = "Нет жизнеспособных сделок. Проверьте ресурсы, рынок и ограничения.";
      else if ((burg.treasury || 0) < 0) status.textContent = "Убыток после закупок и налогов. Попробуйте другой вариант или измените набор товаров.";
      apply.onclick = () => {
        try {
          commit();
        } catch (error) {
          status.textContent = String(error);
          return;
        }
        box.close();
        Layers.draw("goods", "markets", "trade");
        refreshEditors();
        refresh();
      };
    } catch (error) {
      status.textContent = String(error);
    }
  }
  again.onclick = generate;
  cancel.onclick = () => box.close();
  box.onclose = () => box.remove();
  document.body.append(box);
  box.showModal();
  generate();
}

export function editWorkshops(id:number,refresh:()=>void){
  const b=pack.burgs[id];
  const box=document.createElement("dialog");
  box.style.cssText="width:min(38em,88vw);max-height:80vh;border:1px solid #866779;padding:1em;background:#faf8f6;color:#333";
  box.innerHTML=`<strong>Производство · ${escapeHtml(b.name??"")}</strong>
    <p>Товар и объём за месяц</p><div data-rows></div>
    <p><button data-add>+ Добавить товар</button> <button data-preview>Предпросмотр</button></p>
    <p data-result role="status" style="white-space:pre-line"></p>
    <button data-apply disabled>Применить</button> <button data-cancel>Отмена</button>`;
  const list=box.querySelector<HTMLElement>("[data-rows]")!;
  const result=box.querySelector<HTMLElement>("[data-result]")!;
  const apply=box.querySelector<HTMLButtonElement>("[data-apply]")!;
  const goods=workshopOptions(b);
  function reset(){apply.disabled=true;result.textContent=""}
  function add(g=0,n=1){
    const row=document.createElement("div");
    row.style.cssText="display:flex;gap:.5em;margin:.3em 0";
    const select=document.createElement("select");
    select.style.flex="1";
    select.add(new Option("Выберите товар",""));
    for(const i of new Set(g?[g,...goods]:goods))select.add(new Option(Goods.get(i)?.name??String(i),String(i)));
    select.value=g?String(g):"";
    const amount=document.createElement("input");
    amount.type="number";amount.step="0.01";amount.min="0.01";amount.value=String(n);
    amount.style.width="7em";
    const remove=document.createElement("button");
    remove.textContent="Удалить";
    remove.onclick=()=>{row.remove();reset()};
    row.append(select,amount,remove);
    list.append(row);
    reset();
  }
  for(const [g,n] of b.production??[])if(n>0)add(g,n);
  list.oninput=reset;
  list.onchange=reset;
  box.querySelector<HTMLButtonElement>("[data-add]")!.onclick=()=>add();
  box.querySelector<HTMLButtonElement>("[data-cancel]")!.onclick=()=>box.close();
  box.querySelector<HTMLButtonElement>("[data-preview]")!.onclick=()=>{
    reset();
    try{
      const plan=Array.from(list.children,(row):[number,number]=>[+row.querySelector("select")!.value,row.querySelector("input")!.valueAsNumber]);
      if(plan.some(([g])=>!g))throw Error("Выберите товар.");
      const {preview,apply:commit}=previewWorkshops(id,plan);
      const inputs=preview.deals.filter(d=>d[3]===1).map(d=>Goods.get(d[2])?.name+" × "+d[4]);
      result.textContent=(plan.length?"Сырьё: "+(inputs.join(", ")||"нет"):"Все производства будут удалены.")+
        "\nБаланс: "+(b.treasury??0)+" → "+preview.treasury+(preview.treasury<0?" · Убыток":"");
      apply.disabled=false;
      apply.onclick=()=>{
        try{commit();box.close();refreshEditors();refresh();Layers.draw("goods","markets","trade")}
        catch(e){result.textContent=String(e);apply.disabled=true}
      };
    }catch(e){result.textContent=String(e)}
  };
  document.body.append(box);
  box.onclose=()=>box.remove();
  box.showModal();
}
