import { Pack } from "@/model/graph/pack-generator";
import { Goods } from "@/model/economy/goods-generator";
import { Output } from "@/model/economy/output";

export type Territory = {
	id: number;
	name: string;
	province: number;
	parent: number; // 0 for a direct subdivision of a mapped province
	cells: number[];
};

export function provinceLevel(id: number) {
  const province = pack.provinces[id];
  const forms = [province?.formName, ...(province?.tags ?? [])].map(s=>s?.toLowerCase());
  if (forms.some(form=>form==="lordship"||form==="лордство")) return 2;
  if (forms.some(form=>form==="barony"||form==="баронство")) return 1;
  return 0;
}

export const isLordship = (area: Territory) => Boolean(area.parent) || provinceLevel(area.province) === 1;
export const rank = (area: Territory) => isLordship(area) ? "Лордство" : "Баронство";

export function territoryError(area: Territory, others: Territory[]): string {
	const province = pack.provinces[area.province];
	if (!province?.i || province.removed)
		return "Родительская провинция недоступна";
	if (provinceLevel(area.province) === 2 || (area.parent && provinceLevel(area.province))) return "Лордство — последний уровень";
  if (!area.name.trim()) return "Введите название";
	if (!area.cells.length) return "Выделите территорию кистью";
	const parent = others.find((t) => t.id === area.parent);
	if (
		area.parent &&
		(!parent || parent.parent || parent.province !== area.province)
	)
		return "Лордство должно находиться в баронстве";
	const allowed = parent && new Set(parent.cells);
	const cells = new Set(area.cells);
	if (cells.size !== area.cells.length) return "Клетки не должны повторяться";
	for (const cell of cells) {
		if (
			pack.cells.province[cell] !== area.province ||
			pack.cells.state[cell] !== province.state ||
			pack.cells.h[cell] < 20 ||
			(allowed && !allowed.has(cell))
		)
			return "Выход за границу родителя";
	}
	for (const other of others) {
		if (other.id === area.id) continue;
		if (
			other.parent === area.parent &&
			other.cells.some((cell) => cells.has(cell))
		)
			return "Территория уже занята";
		if (
			other.parent === area.id &&
			other.cells.some((cell) => !cells.has(cell))
		)
			return "Сохраните все клетки лордств";
	}
	const pending = [area.cells[0]];
	cells.delete(pending[0]);
	for (const cell of pending) {
		for (const neighbor of pack.cells.c[cell])
			if (cells.delete(neighbor)) pending.push(neighbor);
	}
	return cells.size ? "Соедините выделенные участки или сотрите лишние" : "";
}

// Revalidate after an ordinary boundary change, including loaded maps.
export function territories(): Territory[] {
	const valid: Territory[] = [];
	for (const area of options.map.controlledTerritories ?? []) {
		if (!valid.some((t) => t.id === area.id) && !territoryError(area, valid))
			valid.push(area);
	}
	return valid;
}

export function storeTerritory(area: Territory, remove = false): string {
	const all = options.map.controlledTerritories ?? [];
	if (remove) {
		if (all.some((t) => t.parent === area.id))
			return "Сначала удалите лордства";
		options.map.controlledTerritories = all.filter((t) => t.id !== area.id);
	} else {
		const error = territoryError(area, territories());
		if (error) return error;
		options.map.controlledTerritories = all.some((t) => t.id === area.id)
			? all.map((t) => (t.id === area.id ? area : t))
			: [...all, area];
	}
	Pack.markChanged();
	return "";
}

export function territoryStats(cells: number[]) {
	const { scale, urbanization } = options.map.units.population;
	const biomes = Goods.getBiomesProduction();
	let area = 0,
		people = 0,
		output = 0,
		towns = 0;
	const add = (good: number, units: number) => {
		output += units * (Goods.get(good)?.value ?? 0);
	};
	for (const cell of cells) {
		area += pack.cells.area[cell];
		people += pack.cells.pop[cell] || 0;
		const town = pack.burgs[pack.cells.burg[cell]];
		if (town?.i && !town.removed) {
			towns++;
			people += (town.population || 0) * urbanization.rate;
			for (const [g, u] of town.production ?? []) add(g, u);
		}
		const rural = [
			cell,
			...pack.cells.c[cell].filter(
				(n) => pack.cells.h[n] < 20 && Output.getWorkingCell(n) === cell,
			),
		];
		for (const source of rural) {
			if (!pack.cells.market[source]) continue;
			for (const [g, u] of Object.entries(Output.ofCell(source, biomes)))
				add(+g, u);
		}
	}
	return { area, population: Math.round(people * scale), output, towns };
}
