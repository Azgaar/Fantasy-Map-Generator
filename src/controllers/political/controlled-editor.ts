import { Controllers } from "@/controllers";
import {
	rank,
	isLordship,
	storeTerritory,
	territories,
	territoryError,
	territoryStats,
	type Territory,
} from "@/model/political/controlled";
import { getArea, getAreaUnit } from "@/model/units";
import { Layers } from "@/renderers/layers";
import { viewport } from "@/renderers/viewport/viewport";
import { ensureEl } from "@/utils/node-utils";
import { highlightElement } from "@/ui/map/highlight";
import { zoomTo } from "@/ui/map/zoom";
import { tip } from "@/ui/tooltips";

function caption(cells: number[]) {
	const stats = territoryStats(cells);
	const number = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });
	return [
		number.format(getArea(stats.area)) + " " + getAreaUnit(),
		number.format(stats.population) + " чел.",
		"Города " + stats.towns,
		"Производство " + number.format(stats.output),
	].join(" · ");
}

// Keep list preferences local to this map and independent of layer visibility.
const folds = new WeakMap<object, Set<string>>();
function collapsedRows() {
	let rows = folds.get(pack.provinces);
	if (!rows) {
		rows = new Set<string>();
		folds.set(pack.provinces, rows);
	}
	return rows;
}

export function paintTerritory(
	province: number,
	parent = 0,
	current?: Territory,
) {
	const all = territories();
	const id =
		current?.id ??
		Math.max(0, ...(options.map.controlledTerritories ?? []).map((t) => t.id)) +
			1;
	const draft: Territory = {
		id,
		province,
		parent,
		name: current?.name ?? "",
		cells: current?.cells ?? [],
	};
	const superior = all.find((t) => t.id === parent);
	const boundary = superior && new Set(superior.cells);
	const occupied = new Set(
		all
			.filter((t) => t.id !== id && t.parent === parent)
			.flatMap((t) => t.cells),
	);
	const initial = new Set(draft.cells);
	const controls = document.createElement("div");
	controls.style.cssText =
		"display:grid;gap:.45em;width:23em;white-space:normal";
	controls.innerHTML = `<strong></strong><label>Название <input id="territoryName" maxlength="64" style="width:15em"></label>
    <small>Можно выделить несколько отдельных участков внутри родителя.</small>
    <output id="territoryStats"></output><span role="alert" style="color:#a12727"></span>`;
	controls.querySelector("strong")!.textContent =
		(superior?.name ?? pack.provinces[province].name) + " → " + rank(draft);
	const input = controls.querySelector("input")!;
	input.value = draft.name;
	const message = controls.querySelector("span")!;
	const update = () => {
		controls.querySelector("output")!.textContent = caption(draft.cells);
	};
	update();
	input.oninput = () => {
		message.textContent = "";
	};
	Layers.show("provinces", "borders");
	if (options.map.hideControlledTerritories)
		ensureEl<HTMLInputElement>("showControlled").click();
	void Controllers.PaintEditor.open({
		parentDialogId: "provincesEditor",
		title: "Подконтрольные территории",
		controls,
		keepOrder: true,
		items: [
			{ id: 1, name: "Выделить", color: "#008479" },
			{ id: 0, name: "Ластик", color: "#fff" },
		],
		getValue: (cell) => (initial.has(cell) ? 1 : 0),
		filterCell: (cell) =>
			pack.cells.province[cell] === province &&
			pack.cells.h[cell] >= 20 &&
			(!boundary || boundary.has(cell)) &&
			!occupied.has(cell),
		preview: (changes) => {
			const selected = new Set(initial);
			for (const [cell, values] of changes) {
				if (values[0]) selected.add(cell);
				else selected.delete(cell);
			}
			draft.cells = [...selected];
			message.textContent = "";
			update();
		},
		canApply: () => {
			draft.name = input.value.trim();
			message.textContent = territoryError(draft, territories());
			return !message.textContent;
		},
		onApply: () => {
			const error = storeTerritory(draft);
			if (error) tip(error, false, "error");
			else {
				collapsedRows().delete("p" + province);
				if (parent) collapsedRows().delete("t" + parent);
			}
			Layers.draw("provinces");
		},
		onClose: () => void Controllers.ProvincesEditor.open(),
	});
}

export function appendTerritories(refresh: () => void) {
	const body = ensureEl("provincesBodySection");
	const all = territories();
	const folded = collapsedRows();
	const toggleAll = ensureEl<HTMLButtonElement>("foldTerritories");
	const groups = new Map<string, HTMLButtonElement>();
	const entries: { row: HTMLElement; area: Territory }[] = [];
	const query = ensureEl<HTMLInputElement>("provincesSearch")
		.value.trim()
		.toLowerCase();
	const refreshList = () => {
		for (const [key, button] of groups) {
			const closed = folded.has(key);
			button.textContent = closed ? "▸" : "▾";
			button.setAttribute("aria-expanded", String(!closed));
			button.title =
				(closed ? "Развернуть" : "Свернуть") + " · " + button.dataset.name;
			button.setAttribute("aria-label", button.title);
		}
		for (const { row, area } of entries) {
			const closed =
				folded.has("p" + area.province) ||
				(area.parent && folded.has("t" + area.parent));
			row.style.display = closed ? "none" : "flex";
		}
		toggleAll.hidden = groups.size === 0;
		toggleAll.textContent = [...groups.keys()].every((key) => folded.has(key))
			? "Развернуть все"
			: "Свернуть все";
	};
	toggleAll.onclick = () => {
		const close = [...groups.keys()].some((key) => !folded.has(key));
		for (const key of groups.keys()) {
			if (close) folded.add(key);
			else folded.delete(key);
		}
		refreshList();
	};
	function arrow(key: string, name: string) {
		const button = document.createElement("button");
		button.dataset.name = name;
		button.style.cssText =
			"flex:none;min-width:1.2em;width:1.2em;padding:0;border:0;background:transparent;color:inherit;font-size:1.15em";
		button.onclick = () => {
			if (!folded.delete(key)) folded.add(key);
			refreshList();
		};
		groups.set(key, button);
		return button;
	}
	for (const line of body.querySelectorAll<HTMLElement>(".states")) {
		const province = Number(line.dataset.id);
		const members = all.filter((t) => t.province === province);
		if (!members.length) continue;
		const input = line.querySelector<HTMLInputElement>(
			'input[data-col="name"]',
		)!;
		const label = document.createElement("div");
		label.dataset.col = "name";
		label.style.cssText = "display:flex;align-items:center;min-width:0";
		input.removeAttribute("data-col");
		input.replaceWith(label);
		label.append(arrow("p" + province, pack.provinces[province].name), input);
		let anchor = line;
		const insert = (area: Territory) => {
			const row = document.createElement("section");
			row.dataset.territory = String(area.id);
			row.style.cssText =
				"display:flex;align-items:center;gap:.55em;padding:.35em .6em;border-bottom:1px solid #8884;background:#38899810";
			row.style.paddingLeft = area.parent ? "3.6em" : "1.5em";
			const title = document.createElement("strong");
			title.textContent = "↳ " + rank(area) + " · " + area.name;
			title.style.cssText =
				"max-width:15em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap";
			title.title = area.name;
			const stats = document.createElement("span");
			stats.textContent = caption(area.cells);
			stats.style.flex = "1";
			stats.title =
				"Производство за период по базовой стоимости товаров городов и сельских клеток";
			if (members.some((t) => t.parent === area.id))
				row.append(arrow("t" + area.id, area.name));
			if (query && area.name.toLowerCase().includes(query)) {
				folded.delete("p" + province);
				if (area.parent) folded.delete("t" + area.parent);
			}
			entries.push({ row, area });
			row.append(title, stats);
			const button = (label: string, action: () => void) => {
				const b = document.createElement("button");
				b.textContent = label;
				b.onclick = action;
				row.append(b);
			};
			button("Показать", () => {
				const visible = ensureEl<HTMLInputElement>("showControlled");
				if (!visible.checked) visible.click();
				const path = document.querySelector<SVGPathElement>("#controlled" + area.id);
				if (!path) return;
				// В кадр должны попасть все участки, даже если между ними большой разрыв.
				const box = path.getBBox();
				const scale = Math.min(
					Math.max(viewport.scale, 6),
					(viewport.width * 0.8) / Math.max(box.width, 1),
					(viewport.height * 0.8) / Math.max(box.height, 1),
				);
				highlightElement(path);
				zoomTo(box.x + box.width / 2, box.y + box.height / 2, scale, 1600);
			});
			if (!isLordship(area))
				button("+ Лордство", () => paintTerritory(province, area.id));
			button("Изменить", () => paintTerritory(province, area.parent, area));
			button("Удалить", () => {
				if (all.some((t) => t.parent === area.id))
					return tip("Сначала удалите лордства", false, "error");
				if (!confirm("Удалить разметку «" + area.name + "»?")) return;
				storeTerritory(area, true);
				Layers.draw("provinces");
				refresh();
			});
			anchor.after(row);
			anchor = row;
		};
		for (const barony of all.filter(
			(t) => t.province === province && !t.parent,
		)) {
			insert(barony);
			for (const child of all.filter((t) => t.parent === barony.id))
				insert(child);
		}
	}
	refreshList();
}
