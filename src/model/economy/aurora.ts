import type { Good } from "@/types/economy";

// Activated by the save, never by the world name or a random state's numeric id.
export const isAurora = () => globalThis.options?.map?.economyProfile === "aurora";
export const isIsolatedTribe = (id: number) => isAurora() && pack.states?.[id]?.name === "?";
const country = (id: number) => pack.states?.[id]?.name ?? "";
export const decentralized = (id: number) => pack.states[id]?.decentralized ?? (isAurora() && country(id) === "Кёрсед");
const closed = new Set([
  "Азур",
  "Арагорн",
  "Валлирия",
  "Октавия",
  "Кидо",
  "Восточная Халдия",
  "Северная Халдия",
  "Визнения"
]);
const transit = new Set(["Лао", "Гудрика", "Йотунхельм"]);
const riceShare: Record<string, number> = { Кидо: 0.6, Айдо: 0.3, Лао: 0.25 };
const privateGoods = new Set(["Gunpowder", "Artillery"]);
// A finished metal may have its own recipe. Only use as an ingredient excludes it.
export function isPrivateMetal(good: Good): boolean {
  if (!isAurora() || !good.tags?.some(tag => tag === "ore" || tag === "alloy" || tag === "ingot")) return false;
  return !options.map.goods.some(product => product?.recipes?.some(recipe => recipe[good.i] > 0));
}

const siege = "Осадные машины";
export const dedicatedWorkshop = (name: string) => privateGoods.has(name) || name === siege;

// Relative output per worker. The existing culture, biome, development and zone rules still apply.
export const profiles: Record<string, Record<string, number>> = {
  Кидо: { Ships: 1.26, Sails: 1.15, Ropes: 1.12, Books: 1.14, Wood: 1.12, Tools: 1.1 },
  Этельхельд: { Tools: 1.12, Cloth: 1.1, Cheese: 1.1, Iron: 0.93, Grain: 1.08 },
  Элдия: { Cloth: 1.14, Sails: 1.08, Jewelry: 1.12, Paper: 1.12, Books: 1.12, [siege]: 0.45 },
  Ароса: { Paper: 1.14, Ink: 1.12, Books: 1.14, Soap: 1.12, Glass: 1.12, Garments: 1.1, Leather: 1.08 },
  Йотунхельм: {
    Game: 1.18,
    Furs: 1.15,
    Cattle: 1.18,
    Leather: 1.1,
    "Preserved food": 1.12,
    "Ice Steel": 0.76,
    Glass: 0.65,
    Books: 0.5,
    [siege]: 0.55
  },
  Валлирия: { Ships: 1.22, Sails: 1.13, Ropes: 1.12, Stone: 1.14, Marble: 1.14, Tools: 1.08 },
  Визалия: { Wood: 1.16, Ceramics: 1.16, Leather: 1.08, Glass: 0.65, Books: 0.35, [siege]: 0.5 },
  Мидория: { Iron: 1.22, Leather: 1.13, Tools: 1.1, Game: 1.12, Books: 0.25, Ink: 0.65, Paper: 0.65, [siege]: 0.6 },
  Торак: { Leather: 1.11, Cloth: 1.12, Boots: 1.11, Garments: 1.1, Cheese: 1.08, Candles: 1.08 },
  Азур: { Grain: 1.16, Cattle: 1.11, "Preserved food": 1.13, Cheese: 1.1, Tools: 1.08 },
  Айдо: { Ships: 1.1, Sails: 1.12, Cloth: 1.12, Ropes: 1.12, Tools: 1.06, Grain: 1.07 },
  "Восточная Халдия": { Books: 1.2, Paper: 1.15, Ink: 1.13, Iron: 1.09, Wine: 1.1, Grain: 1.09 },
  Гудрика: { Wood: 1.2, Furs: 1.18, Game: 1.14, Tar: 1.11, Tools: 1.09 },
  Октавия: { Grain: 1.2, Cattle: 1.15, Cheese: 1.14, "Preserved food": 1.16, Barrels: 1.08 },
  Нордхельм: { Fish: 1.14, Leather: 1.11, Tools: 1.11, Ships: 1.09, Arms: 1.1, [siege]: 0.8 },
  "Южная Халдия": { Coins: 1.16, Paper: 1.12, Ink: 1.09, Glass: 1.08, Jewelry: 1.1, Cloth: 1.08 },
  Лирон: { Garments: 1.15, Leather: 1.1, Cloth: 1.15, Ships: 1.1, Sails: 1.1, Soap: 1.08 },
  Элей: { Tools: 1.18, Books: 1.1, Ships: 1.1, Gunpowder: 1.15, Artillery: 1.12, [siege]: 1.1 },
  Алтай: {
    Horses: 1.2,
    Cattle: 1.14,
    Sheep: 1.14,
    Leather: 1.14,
    Harnesses: 1.15,
    Cheese: 1.09,
    Books: 0.58,
    Ships: 0.45,
    [siege]: 0.65
  },
  Арагорн: { Tools: 1.15, Arms: 1.09, Wood: 1.1, Stone: 1.11, "Preserved food": 1.1 },
  "Северная Халдия": { Grain: 1.08, Cattle: 1.11, Leather: 1.09, Wood: 1.12, Tools: 1.1, Books: 0.75, [siege]: 0.83 },
  Лао: { Tools: 1.12, Ships: 1.1, Cloth: 1.12, Sails: 1.1, Arms: 1.08, Books: 0.82 },
  Каора: { Cloth: 1.12, Garments: 1.12, Cheese: 1.12, Ceramics: 1.12, Dates: 1.15, Glass: 0.8, [siege]: 0.7 },
  Хильдхельм: { Arms: 1.15, Tools: 1.13, Ships: 1.11, Harnesses: 1.1, Leather: 1.09 },
  "Великая Орда": {
    Cattle: 1.16,
    Sheep: 1.14,
    Horses: 1.2,
    Leather: 1.12,
    Harnesses: 1.12,
    Jewelry: 0.76,
    Books: 0.5,
    [siege]: 0.58
  },
  "Малая Халдия": { Paper: 1.09, Ink: 1.08, Books: 1.09, Iron: 1.08, Grain: 1.06 },
  Кёрсед: { [siege]: 0.55 }
};

export function canProduce(name: string, id: number) {
  if (privateGoods.has(name)) return country(id) === "Элей";
  if (name === "Slaves") return !closed.has(country(id)) && !transit.has(country(id));
  if (name === "Рис") return !!riceShare[country(id)];
  return true;
}

export function canTrade(name: string, seller: number, buyer: number) {
  if (seller !== buyer && (isIsolatedTribe(seller) || isIsolatedTribe(buyer))) return false;
  if (privateGoods.has(name)) return country(seller) === "Элей" && country(buyer) === "Элей";
  return (
    name !== "Slaves" || !(closed.has(country(seller)) || closed.has(country(buyer)) || transit.has(country(buyer)))
  );
}

export function canStock(name: string, id: number) {
  return name === "Slaves" ? !closed.has(country(id)) : canTrade(name, id, id);
}

// The market pool does not track the nationality of rural buyers.
export function ruralPurchase(name: string, id: number) {
  return !privateGoods.has(name) && name !== "Slaves" && canTrade(name, id, id);
}

export function grainShare(id: number) {
  return riceShare[country(id)] ?? 0;
}

export function foodTreaty(exporter: number, importer: number) {
  return country(exporter) === "Октавия" && ["Валлирия", "Северная Халдия"].includes(country(importer));
}

export function configureAurora(goods: Good[]) {
  const find = (name: string) => goods.find(g => g.name === name);
  let next = Math.max(0, ...goods.map(g => g.i)) + 1;
  const grain = find("Grain");
  if (grain && !find("Рис"))
    goods.push({
      i: next++,
      name: "Рис",
      icon: "glyph-1f35a",
      color: "#b5c976",
      value: grain.value,
      carriage: grain.carriage,
      unit: grain.unit,
      tags: ["food"],
      demandCoverage: { food: 1 },
      development: grain.development,
      distribution: "minHabitability(10) && minHeight(20)",
      deposits: [14, 21],
      clustering: 0.55
    });
  const wood = find("Wood"),
    ropes = find("Ropes"),
    tools = find("Tools");
  if (wood && ropes && tools && !find(siege))
    goods.push({
      i: next++,
      name: siege,
      icon: "glyph-1f6de",
      color: "#9f754d",
      value: 19,
      carriage: 3,
      unit: "шт.",
      tags: ["military"],
      demandCoverage: { military: 1 },
      development: 15,
      recipes: [{ [wood.i]: 2, [ropes.i]: 0.25, [tools.i]: 0.25 }]
    });
  for (const good of goods) {
    if (good.name === "Artillery") good.development = 30;
    // The old save has thousands of deposits. The new per-map yield would multiply supply again.
    if (good.deposits && !good.recipes && good.value < 20) good.depositYield = 0.06;
    if (good.name === "Ships") good.depositYield = 0.01;
    if (good.name === "Books") good.depositYield = 0;
    for (const state of pack.states) {
      if (!state || state.removed) continue;
      const factor = canProduce(good.name, state.i) ? profiles[state.name]?.[good.name] : 0;
      if (state.name === "Кёрсед" && factor === undefined && good.multipliers?.state)
        delete good.multipliers.state[state.i];
      if (factor === undefined) continue;
      good.multipliers ??= {};
      good.multipliers.state ??= {};
      good.multipliers.state[state.i] = factor;
    }
  }
}
