import { axisLeft, axisTop, create, extent, max, mean, min, scaleBand, scaleLinear, sum } from "d3";
import { KOPPEN_CLASSES, KOPPEN_CODES } from "@/data/koppen";
import { Goods } from "@/model/economy/goods-generator";
import { Markets } from "@/model/economy/markets-generator";
import { Output } from "@/model/economy/output";
import { Production } from "@/model/economy/production-generator";
import { mapHistory } from "@/model/map-history";
import { Koppen } from "@/model/physical/climate/koppen";
import { convertTemperature, formatPrice, getArea, getAreaUnit, getHeight, getPrecipitation } from "@/model/units";
import { Csv } from "@/services/io/csv";
import { getFileName } from "@/services/io/file-name";
import { Dialog } from "@/ui/dialog/dialog";
import { toast } from "@/ui/toasts";
import { downloadFile } from "@/utils/file-utils";
import { isWater } from "@/utils/height-utils";
import { t } from "@/utils/i18n";
import { ensureEl, findEl } from "@/utils/node-utils";
import { rn, si } from "@/utils/number-utils";

interface Dimension {
  label: string;
  getId: (cellId: number, contribution: Contribution) => number;
  getName: (id: string | number) => string;
  getColors: () => Record<string, string>;
  landOnly: boolean;
  requires?: string;
}

interface Metric {
  label: string;
  hint?: string;
  stringify: (value: number) => string;
  aggregate: (values: number[]) => number;
  formatTicks: (value: number) => string | number;
  stackable: boolean;
  landOnly: boolean;
  quantize?: (cellId: number) => number; // scalar metrics: one value per cell
  getContributions?: (cellId: number, ctx: ProductionContext) => Contribution[]; // tagged metrics: many per cell
  prepare?: () => ProductionContext; // computed once per render and passed to getContributions
  provides?: string[]; // contribution tags this metric supplies (matched against Dimension.requires)
}

interface Contribution {
  value: number;
  good?: number;
}

type ChartType = "stackedBar" | "normalizedStackedBar";
type SortMode = "value" | "name" | "natural";

interface ChartOptions {
  id: number;
  entity: string;
  plotBy: string;
  groupBy: string;
  sorting: SortMode;
  groupSorting: SortMode;
  type: ChartType;
  excludeNeutral: boolean;
}

export interface ChartDatum {
  name: string;
  group: string;
  value: number;
}

interface BarSegment extends ChartDatum {
  x0: number;
  x1: number;
  share: number;
}

interface ProductionContext {
  rural: Record<number, number>[]; // by cell
}

type NamedColored = { name?: string; color?: string };
type CollectionKey = "states" | "cultures" | "religions" | "provinces";

const entitiesMap: Record<string, Dimension> = {
  states: {
    label: t("State"),
    getId: cellId => pack.cells.state[cellId],
    getName: nameGetter("states"),
    getColors: colorsGetter("states"),
    landOnly: true
  },
  cultures: {
    label: t("Culture"),
    getId: cellId => pack.cells.culture[cellId],
    getName: nameGetter("cultures"),
    getColors: colorsGetter("cultures"),
    landOnly: true
  },
  religions: {
    label: t("Religion"),
    getId: cellId => pack.cells.religion[cellId],
    getName: nameGetter("religions"),
    getColors: colorsGetter("religions"),
    landOnly: true
  },
  provinces: {
    label: t("Province"),
    getId: cellId => pack.cells.province[cellId],
    getName: nameGetter("provinces"),
    getColors: colorsGetter("provinces"),
    landOnly: true
  },
  biomes: {
    label: t("Biome"),
    getId: cellId => pack.cells.biome[cellId],
    getName: biomeNameGetter,
    getColors: biomeColorsGetter,
    landOnly: false
  },
  koppen: {
    label: t("Köppen"),
    getId: cellId => KOPPEN_CODES.indexOf(Koppen.getClass(cellId)) + 1, // from 1, as 0 is the neutral element
    getName: koppenNameGetter,
    getColors: koppenColorsGetter,
    landOnly: true
  },
  markets: {
    label: t("Market"),
    getId: cellId => pack.cells.market[cellId],
    getName: marketNameGetter,
    getColors: marketColorsGetter,
    landOnly: false
  },
  goods: {
    label: t("Good"),
    requires: "good",
    getId: (_cellId, contribution) => contribution.good!,
    getName: goodNameGetter,
    getColors: goodColorsGetter,
    landOnly: false
  }
};

const quantizationMap: Record<string, Metric> = {
  total_population: {
    label: t("Total population"),
    quantize: cellId => getUrbanPopulation(cellId) + getRuralPopulation(cellId),
    aggregate: values => rn(sum(values)),
    formatTicks: value => si(value),
    stringify: value => value.toLocaleString(),
    stackable: true,
    landOnly: true
  },
  urban_population: {
    label: t("Urban population"),
    quantize: getUrbanPopulation,
    aggregate: values => rn(sum(values)),
    formatTicks: value => si(value),
    stringify: value => value.toLocaleString(),
    stackable: true,
    landOnly: true
  },
  rural_population: {
    label: t("Rural population"),
    quantize: getRuralPopulation,
    aggregate: values => rn(sum(values)),
    formatTicks: value => si(value),
    stringify: value => value.toLocaleString(),
    stackable: true,
    landOnly: true
  },
  area: {
    label: t("Land area"),
    quantize: cellId => getArea(pack.cells.area[cellId]),
    aggregate: values => rn(sum(values)),
    formatTicks: value => `${si(value)} ${getAreaUnit()}`,
    stringify: value => `${value.toLocaleString()} ${getAreaUnit()}`,
    stackable: true,
    landOnly: true
  },
  cells: {
    label: t("Cells"),
    hint: t("Number of land cells"),
    quantize: () => 1,
    aggregate: values => sum(values),
    formatTicks: value => value,
    stringify: value => value.toLocaleString(),
    stackable: true,
    landOnly: true
  },
  burgs_number: {
    label: t("Burgs"),
    hint: t("Number of burgs"),
    quantize: cellId => (pack.cells.burg[cellId] ? 1 : 0),
    aggregate: values => sum(values),
    formatTicks: value => value,
    stringify: value => value.toLocaleString(),
    stackable: true,
    landOnly: true
  },
  average_elevation: {
    label: t("Average elevation"),
    quantize: cellId => pack.cells.h[cellId],
    aggregate: values => mean(values)!,
    formatTicks: value => getHeight(value),
    stringify: value => getHeight(value),
    stackable: false,
    landOnly: false
  },
  max_elevation: {
    label: t("Maximum mean elevation"),
    quantize: cellId => pack.cells.h[cellId],
    aggregate: values => max(values)!,
    formatTicks: value => getHeight(value),
    stringify: value => getHeight(value),
    stackable: false,
    landOnly: false
  },
  min_elevation: {
    label: t("Minimum mean elevation"),
    quantize: cellId => pack.cells.h[cellId],
    aggregate: values => min(values)!,
    formatTicks: value => getHeight(value),
    stringify: value => getHeight(value),
    stackable: false,
    landOnly: false
  },
  average_temperature: {
    label: t("Annual mean temperature"),
    quantize: cellId => grid.cells.temp[pack.cells.g[cellId]],
    aggregate: values => mean(values)!,
    formatTicks: value => convertTemperature(value),
    stringify: value => convertTemperature(value),
    stackable: false,
    landOnly: false
  },
  max_temperature: {
    label: t("Annual max temperature"),
    hint: t("Highest mean temperature of the year"),
    quantize: cellId => grid.cells.temp[pack.cells.g[cellId]],
    aggregate: values => max(values)!,
    formatTicks: value => convertTemperature(value),
    stringify: value => convertTemperature(value),
    stackable: false,
    landOnly: false
  },
  min_temperature: {
    label: t("Annual min temperature"),
    hint: t("Lowest mean temperature of the year"),
    quantize: cellId => grid.cells.temp[pack.cells.g[cellId]],
    aggregate: values => min(values)!,
    formatTicks: value => convertTemperature(value),
    stringify: value => convertTemperature(value),
    stackable: false,
    landOnly: false
  },
  average_precipitation: {
    label: t("Annual mean precipitation"),
    quantize: cellId => grid.cells.prec[pack.cells.g[cellId]],
    aggregate: values => rn(mean(values)!),
    formatTicks: value => getPrecipitation(rn(value)),
    stringify: value => getPrecipitation(rn(value)),
    stackable: false,
    landOnly: true
  },
  max_precipitation: {
    label: t("Annual max precipitation"),
    hint: t("Highest mean precipitation of the year"),
    quantize: cellId => grid.cells.prec[pack.cells.g[cellId]],
    aggregate: values => rn(max(values)!),
    formatTicks: value => getPrecipitation(rn(value)),
    stringify: value => getPrecipitation(rn(value)),
    stackable: false,
    landOnly: true
  },
  min_precipitation: {
    label: t("Annual min precipitation"),
    hint: t("Lowest mean precipitation of the year"),
    quantize: cellId => grid.cells.prec[pack.cells.g[cellId]],
    aggregate: values => rn(min(values)!),
    formatTicks: value => getPrecipitation(rn(value)),
    stringify: value => getPrecipitation(rn(value)),
    stackable: false,
    landOnly: true
  },
  coastal_cells: {
    label: t("Number of coastal cells"),
    quantize: cellId => (pack.cells.t[cellId] === 1 ? 1 : 0),
    aggregate: values => sum(values),
    formatTicks: value => value,
    stringify: value => value.toLocaleString(),
    stackable: true,
    landOnly: true
  },
  river_cells: {
    label: t("Number of river cells"),
    quantize: cellId => (pack.cells.r[cellId] ? 1 : 0),
    aggregate: values => sum(values),
    formatTicks: value => value,
    stringify: value => value.toLocaleString(),
    stackable: true,
    landOnly: true
  },
  production_value: {
    label: t("Production value"),
    hint: t("Worth of produced goods"),
    provides: ["good"],
    prepare: () => ({ rural: Output.getRural() }),
    getContributions: (cellId, { rural }) => {
      const produced = getCellProductionByGood(cellId, rural);
      const contributions: Contribution[] = [];
      for (const [goodId, units] of Object.entries(produced)) {
        const good = Goods.get(+goodId);
        if (good) contributions.push({ good: +goodId, value: units * good.value });
      }
      return contributions;
    },
    aggregate: values => rn(sum(values)),
    formatTicks: value => si(value),
    stringify: value => formatPrice(value),
    stackable: true,
    landOnly: true
  },
  production_units: {
    label: t("Production volume"),
    hint: t("Units of goods produced"),
    provides: ["good"],
    prepare: () => ({ rural: Output.getRural() }),
    getContributions: (cellId, { rural }) => {
      const produced = getCellProductionByGood(cellId, rural);
      const contributions: Contribution[] = [];
      for (const [goodId, units] of Object.entries(produced)) contributions.push({ good: +goodId, value: units });
      return contributions;
    },
    aggregate: values => rn(sum(values)),
    formatTicks: value => si(value),
    stringify: value => `${value.toLocaleString()} units`,
    stackable: true,
    landOnly: true
  },
  burgs_profit: {
    label: t("Burgs profit"),
    hint: t("Burgs profit from trade and manufacturing"),
    quantize: cellId => {
      const burgId = pack.cells.burg[cellId];
      return burgId ? pack.burgs[burgId].product || 0 : 0;
    },
    aggregate: values => rn(sum(values)),
    formatTicks: value => si(value),
    stringify: value => formatPrice(value),
    stackable: true,
    landOnly: true
  }
};

const plotTypeMap: Record<ChartType, { normalize: boolean; formatX?: (value: number) => string | number }> = {
  stackedBar: { normalize: false },
  normalizedStackedBar: { normalize: true, formatX: value => `${rn(value * 100)}%` }
};

let charts: ChartOptions[] = [];
let chartedMap: number | undefined; // the map the charts were built for, by its creation stamp
function open() {
  if (options.app.mode) return;
  renderDialog();
  changeViewColumns();
  updateMetricInfo();
  updateGroupSortingState();

  Dialog.closeAll("#chartsOverview, .stable");

  const currentMap = mapHistory.at(-1)?.created;
  if (chartedMap !== currentMap) {
    charts = [];
    chartedMap = currentMap;
  }

  if (!charts.length) addChart();
  else for (const chart of charts) renderChart(chart);

  Dialog.open("chartsOverview", {
    resizable: true,
    title: t("Data Charts"),
    width: "60vw",
    height: "auto",
    position: { my: "center", at: "center", of: "svg" },
    onClose: handleClose
  });
}

function renderDialog() {
  Dialog.destroy("chartsOverview");
  const entities = Object.entries(entitiesMap).map(([entity, { label }]): [string, string] => [entity, label]);
  const plotBy = Object.entries(quantizationMap).map(([plotBy, { label }]): [string, string] => [plotBy, label]);

  const createOption = ([value, label]: [string, string]) => `<option value="${value}">${label}</option>`;
  const createOptions = (values: [string, string][]) => values.map(createOption).join("");

  const html = /* html */ `<div id="chartsOverview" class="dialog stable">
    <form id="chartsOverview__form">
      <div>
        <button data-tip="${t("Add")}" type="submit">${t("Plot")}</button>

        <select data-tip="${t("Select entity (y axis)")}" id="chartsOverview__entitiesSelect">
          ${createOptions(entities)}
        </select>

        <label for="chartsOverview__plotBySelect" data-tip="${t("Select metric to plot (x axis)")}">
          <span>${t("by")}</span>
          <select id="chartsOverview__plotBySelect">
            ${createOptions(plotBy)}
          </select>
          <i id="chartsOverview__plotByInfo" class="icon-info-circled" style="display: none"></i>
        </label>

        <label for="chartsOverview__groupBySelect" data-tip="${t("Select entity to group by. If you don't need grouping, set it the same as the entity")}">
          <span>${t("grouped by")}</span>
          <select id="chartsOverview__groupBySelect">
            ${createOptions(entities)}
          </select>
        </label>

        <label data-tip="${t("Sorting type")}" for="chartsOverview__sortingSelect">
          <span>${t("sorted")}</span>
          <select id="chartsOverview__sortingSelect">
            <option value="value">${t("by value")}</option>
            <option value="name">${t("by name")}</option>
            <option value="natural">${t("naturally")}</option>
          </select>
        </label>
      </div>

      <div>
        <label data-tip="${t("Select chart type")}" for="chartsOverview__chartType">
          <span>${t("Type")}</span>
          <select id="chartsOverview__chartType">
            <option value="stackedBar" selected>${t("Stacked Bar")}</option>
            <option value="normalizedStackedBar">${t("Normalized Bar")}</option>
          </select>
        </label>

        <label data-tip="${t("Select group sorting (x axis)")}" for="chartsOverview__groupSortingSelect">
          <span>${t("Group sorting")}</span>
          <select id="chartsOverview__groupSortingSelect">
            <option value="value">${t("by value")}</option>
            <option value="name">${t("by name")}</option>
            <option value="natural">${t("naturally")}</option>
          </select>
        </label>

        <label data-tip="${t("Exclude zero element from the results (id 0, e.g. the neutral state)")}" for="chartsOverview__excludeNeutral">
          <input id="chartsOverview__excludeNeutral" type="checkbox" class="native" />
          <span>${t("Exclude neutral")}</span>
        </label>

        <label data-tip="${t("Show the charts in 1, 2, 3 or 4 columns")}" for="chartsOverview__viewColumns" style="margin-left: auto">
          <span>${t("Columns")}</span>
          <select id="chartsOverview__viewColumns">
            <option value="1" selected>1</option>
            <option value="2">2</option>
            <option value="3">3</option>
            <option value="4">4</option>
          </select>
        </label>
      </div>
    </form>

    <section id="chartsOverview__charts"></section>
  </div>`;

  ensureEl("dialogs").insertAdjacentHTML("beforeend", html);

  // set defaults
  ensureEl<HTMLSelectElement>("chartsOverview__entitiesSelect").value = "states";
  ensureEl<HTMLSelectElement>("chartsOverview__plotBySelect").value = "total_population";
  ensureEl<HTMLSelectElement>("chartsOverview__groupBySelect").value = "cultures";

  ensureEl("chartsOverview__form").addEventListener("submit", addChart as EventListener);
  ensureEl("chartsOverview__viewColumns").addEventListener("change", changeViewColumns);
  ensureEl("chartsOverview__plotBySelect").addEventListener("change", () => {
    updateMetricInfo();
    updateGroupSortingState();
  });
  ensureEl("chartsOverview__entitiesSelect").addEventListener("change", updateGroupSortingState);
  ensureEl("chartsOverview__groupBySelect").addEventListener("change", updateGroupSortingState);

  findEl("chartsOverviewStyle")?.remove();
  const style = document.createElement("style");
  style.id = "chartsOverviewStyle";
  style.textContent = /* css */ `
    #chartsOverview {
      max-width: 90vw !important;
      max-height: 90vh !important;
      overflow: hidden;
      display: grid;
      grid-template-rows: auto 1fr;
    }

    #chartsOverview__form {
      display: grid;
      gap: 0.5em;
      font-size: 1.1em;
      margin: 0.3em 0 0.6em;
    }

    #chartsOverview__form > div {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.3em 0.8em;
    }

    #chartsOverview__form label {
      display: inline-flex;
      align-items: center;
      gap: 0.4em;
    }

    #chartsOverview__charts {
      overflow: auto;
      scroll-behavior: smooth;
      display: grid;
    }

    #chartsOverview__charts figure {
      margin: 0;
      padding: 0.6em 0 1em;
      border-top: 1px solid rgba(128, 128, 128, 0.4);
    }

    #chartsOverview__charts figcaption {
      font-size: 1.2em;
      margin: 0 1% 0.4em 4%;
      display: grid;
      align-items: center;
      grid-template-columns: 1fr auto;
    }

    #chartsOverview__plotByInfo {
      cursor: help;
      opacity: 0.6;
    }
  `;
  document.head.appendChild(style);
}

// Show the selected metric's hint via an info icon tooltip (keeps the dropdown labels compact).
function updateMetricInfo() {
  const plotBy = ensureEl<HTMLSelectElement>("chartsOverview__plotBySelect").value;
  const info = ensureEl("chartsOverview__plotByInfo");
  const { hint } = quantizationMap[plotBy];
  if (hint) {
    info.dataset.tip = hint;
    info.style.display = "";
  } else {
    info.style.display = "none";
  }
}

function updateGroupSortingState() {
  const entity = ensureEl<HTMLSelectElement>("chartsOverview__entitiesSelect").value;
  const plotBy = ensureEl<HTMLSelectElement>("chartsOverview__plotBySelect").value;
  const groupBy = ensureEl<HTMLSelectElement>("chartsOverview__groupBySelect").value;
  const disabled = groupBy === entity || !quantizationMap[plotBy].stackable;
  ensureEl<HTMLSelectElement>("chartsOverview__groupSortingSelect").disabled = disabled;
}

function addChart(event?: Event) {
  if (event) event.preventDefault();

  const entity = ensureEl<HTMLSelectElement>("chartsOverview__entitiesSelect").value;
  const plotBy = ensureEl<HTMLSelectElement>("chartsOverview__plotBySelect").value;
  let groupBy = ensureEl<HTMLSelectElement>("chartsOverview__groupBySelect").value;
  const sorting = ensureEl<HTMLSelectElement>("chartsOverview__sortingSelect").value as SortMode;
  const groupSorting = ensureEl<HTMLSelectElement>("chartsOverview__groupSortingSelect").value as SortMode;
  const type = ensureEl<HTMLSelectElement>("chartsOverview__chartType").value as ChartType;
  const excludeNeutral = ensureEl<HTMLInputElement>("chartsOverview__excludeNeutral").checked;

  const { label: plotByLabel, stackable, provides = [] } = quantizationMap[plotBy];

  // some dimensions need a contribution tag the metric must provide (e.g. goods need a per-good
  // metric); show an error and skip plotting when the requested chart is not possible
  const lacksTag = (dimension: string) => {
    const required = entitiesMap[dimension].requires;
    return required ? !provides.includes(required) : false;
  };
  const incompatible = [entity, groupBy].find(lacksTag);
  if (incompatible) {
    toast(
      t("{{plot}} cannot be broken down by {{group}}", {
        plot: plotByLabel,
        group: entitiesMap[incompatible].label.toLowerCase()
      }),
      "error"
    );
    return;
  }

  if (!stackable && groupBy !== entity) {
    toast(t("Grouping is not supported for {{plot}}", { plot: plotBy }), "warn");
    groupBy = entity;
  }

  const chartOptions: ChartOptions = {
    id: Date.now(),
    entity,
    plotBy,
    groupBy,
    sorting,
    groupSorting,
    type,
    excludeNeutral
  };
  charts.push(chartOptions);
  renderChart(chartOptions);
  updateDialogPosition();
}

function renderChart({ id, entity, plotBy, groupBy, sorting, groupSorting, type, excludeNeutral }: ChartOptions) {
  const {
    label: plotByLabel,
    stringify,
    quantize,
    getContributions,
    prepare,
    aggregate,
    formatTicks,
    landOnly: plotByLandOnly
  } = quantizationMap[plotBy];

  const noGrouping = groupBy === entity;

  const {
    label: entityLabel,
    getName: getEntityName,
    getId: getEntityId,
    landOnly: entityLandOnly
  } = entitiesMap[entity];
  const { label: groupLabel, getName: getGroupName, getId: getGroupId, getColors } = entitiesMap[groupBy];

  // A metric turns each cell into one or more {value, ...tags} contributions; scalar metrics emit
  // a single untagged value. Each dimension then reads its bucket id off the cell or the contribution.
  const ctx = prepare ? prepare() : undefined;
  const contributionsOf: (cellId: number) => Contribution[] = getContributions
    ? cellId => getContributions(cellId, ctx!)
    : cellId => [{ value: quantize!(cellId) }];

  const title = noGrouping
    ? t("{{- metric}} by {{- entity}}", { metric: plotByLabel, entity: entityLabel })
    : t("{{- metric}} by {{- entity}}, grouped by {{- group}}", {
        metric: plotByLabel,
        entity: entityLabel,
        group: groupLabel
      });

  const tooltip = (entityName: string, group: string, value: number, percentage: number) => {
    const entityTip = `${entityLabel}: ${entityName}`;
    const groupTip = noGrouping ? "" : `${groupLabel}: ${group}`;
    let valueTip = `${plotByLabel}: ${stringify(value)}`;
    if (!noGrouping) valueTip += ` (${rn(percentage * 100)}%)`;
    return [entityTip, groupTip, valueTip].filter(Boolean);
  };

  const dataCollection: Record<number, Record<number, number[]>> = {};
  const groups = new Set<number>();

  for (const cellId of pack.cells.i) {
    if ((entityLandOnly || plotByLandOnly) && isWater(cellId, pack)) continue;

    for (const contribution of contributionsOf(cellId)) {
      const entityId = getEntityId(cellId, contribution);
      const groupId = getGroupId(cellId, contribution);

      // id 0 is the neutral placeholder; skip it when requested
      if (excludeNeutral && (entityId === 0 || groupId === 0)) continue;

      const { value } = contribution;

      if (!dataCollection[entityId]) dataCollection[entityId] = { [groupId]: [value] };
      else if (!dataCollection[entityId][groupId]) dataCollection[entityId][groupId] = [value];
      else dataCollection[entityId][groupId].push(value);

      groups.add(groupId);
    }
  }

  const chartData: ChartDatum[] = Object.entries(dataCollection).flatMap(([entityId, groupData]) => {
    const name = getEntityName(entityId);
    return Object.entries(groupData).map(([groupId, values]): ChartDatum => {
      const group = getGroupName(groupId);
      const value = aggregate(values);
      return { name, group, value };
    });
  });

  const naturalGroups = [...groups].sort((a, b) => a - b).map(getGroupName);
  const { sortedData, entities, legendGroups, segments } = prepareChartLayout(
    chartData,
    sorting,
    groupSorting,
    plotTypeMap[type].normalize,
    naturalGroups
  );
  const colors = getColors();
  const { formatX = formatTicks } = plotTypeMap[type];

  const $chart = createStackedBarChart({ entities, legendGroups, segments }, { colors, tooltip, formatX });
  insertChart(id, sortedData, $chart, title);

  ensureEl("chartsOverview__charts").lastElementChild?.scrollIntoView();
}

// based on observablehq.com/@d3/stacked-horizontal-bar-chart
function createStackedBarChart(
  {
    entities,
    legendGroups,
    segments
  }: {
    entities: string[];
    legendGroups: string[];
    segments: BarSegment[];
  },
  {
    colors,
    tooltip,
    formatX
  }: {
    colors: Record<string, string>;
    tooltip: (entity: string, group: string, value: number, percentage: number) => string[];
    formatX: (value: number) => string | number;
  }
): SVGSVGElement {
  const yScaleMinWidth = getTextMinWidth(entities);
  const legendRows = calculateLegendRows(legendGroups, WIDTH - yScaleMinWidth - 15);

  const margin = { top: 30, right: 15, bottom: legendRows * 20 + 10, left: yScaleMinWidth };
  const xRange = [margin.left, WIDTH - margin.right];
  const height = entities.length * 25 + margin.top + margin.bottom;
  const yRange = [height - margin.bottom, margin.top];

  const edges = segments.flatMap(s => [s.x0, s.x1]);
  const xDomain = (edges.length ? extent(edges) : [0, 0]) as [number, number];

  const xScale = scaleLinear(xDomain, xRange);
  const yScale = scaleBand(entities, yRange).paddingInner(Y_PADDING);

  const xAxis = axisTop(xScale).ticks(WIDTH / 80, null);
  const yAxis = axisLeft(yScale).tickSizeOuter(0);

  const svg = create("svg")
    .attr("version", "1.1")
    .attr("xmlns", "http://www.w3.org/2000/svg")
    .attr("viewBox", `0 0 ${WIDTH} ${height}`)
    .attr("style", "max-width: 100%; height: auto; height: intrinsic;");

  svg
    .append("g")
    .attr("transform", `translate(0,${margin.top})`)
    .call(xAxis)
    .call(g => g.select(".domain").remove())
    .call(g => g.selectAll<SVGTextElement, number>("text").text(d => formatX(d)))
    .call(g =>
      g
        .selectAll(".tick line")
        .clone()
        .attr("y2", height - margin.top - margin.bottom)
        .attr("stroke-opacity", 0.1)
    );

  svg
    .append("g")
    .attr("stroke", "#666")
    .attr("stroke-width", 0.5)
    .selectAll<SVGRectElement, BarSegment>("rect")
    .data(segments)
    .join("rect")
    .attr("fill", d => colors[d.group])
    .attr("x", d => Math.min(xScale(d.x0), xScale(d.x1)))
    .attr("y", d => yScale(d.name)!)
    .attr("width", d => Math.abs(xScale(d.x0) - xScale(d.x1)))
    .attr("height", yScale.bandwidth())
    .attr("data-tip", d => tooltip(d.name, d.group, d.value, d.share).join(". "));

  svg
    .append("g")
    .attr("transform", `translate(${xScale(0)},0)`)
    .call(yAxis);

  const rowElements = Math.ceil(legendGroups.length / Math.max(1, legendRows));
  const columnWidth = WIDTH / (rowElements + 0.5);

  const ROW_HEIGHT = 20;

  const getLegendX = (_d: string, i: number) => (i % rowElements) * columnWidth;
  const getLegendLabelX = (d: string, i: number) => getLegendX(d, i) + LABEL_GAP;
  const getLegendY = (_d: string, i: number) => Math.floor(i / rowElements) * ROW_HEIGHT;

  const legend = svg
    .append("g")
    .attr("stroke", "#666")
    .attr("stroke-width", 0.5)
    .attr("dominant-baseline", "central")
    .attr("transform", `translate(${margin.left},${height - margin.bottom + 15})`);

  legend
    .selectAll("circle")
    .data(legendGroups)
    .join("rect")
    .attr("x", getLegendX)
    .attr("y", getLegendY)
    .attr("width", 10)
    .attr("height", 10)
    .attr("transform", "translate(-5, -5)")
    .attr("fill", (d: string) => colors[d]);

  legend
    .selectAll("text")
    .data(legendGroups)
    .join("text")
    .attr("x", getLegendLabelX)
    .attr("y", getLegendY)
    .text((d: string) => d);

  return svg.node() as SVGSVGElement;
}

function insertChart(id: number, sortedData: ChartDatum[], $chart: SVGSVGElement, title: string) {
  const $chartContainer = ensureEl("chartsOverview__charts");

  const $figure = document.createElement("figure");
  const $caption = document.createElement("figcaption");

  const figureNo = $chartContainer.childElementCount + 1;
  $caption.innerHTML = /* html */ `
    <div>
      <strong>${t("Figure {{number}}", { number: figureNo })}</strong>. ${title}
    </div>
    <div>
      <button data-tip="${t("Download the chart data as a CSV file")}" class="icon-download"></button>
      <button data-tip="${t("Download the chart as a PNG image")}" class="icon-export"></button>
      <button data-tip="${t("Download the chart in SVG format (vector, opens in a browser or Inkscape)")}" class="icon-chart-bar"></button>
      <button data-tip="${t("Remove")}" class="icon-trash"></button>
    </div>
  `;

  // caption (label + controls) sits above the chart
  $figure.appendChild($caption);
  $figure.appendChild($chart);
  $chartContainer.appendChild($figure);

  const downloadChartData = () => {
    const rows = sortedData.map(({ name, group, value }) => [name, group, value]);
    Csv.download(title, ["Name", "Group", "Value"], rows);
  };

  const downloadChartSvg = () => {
    const name = `${getFileName(title)}.svg`;
    const clone = $chart.cloneNode(true) as SVGSVGElement;
    for (const bar of clone.querySelectorAll("[data-tip]")) {
      const hover = document.createElementNS("http://www.w3.org/2000/svg", "title"); // the file has no app tooltip
      hover.textContent = bar.getAttribute("data-tip");
      bar.append(hover);
    }
    downloadFile(clone.outerHTML, name);
  };

  // rasterize the SVG onto a canvas for users unfamiliar with the vector format
  const downloadChartPng = () => {
    const { width, height } = $chart.viewBox.baseVal;
    const clone = $chart.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("width", String(width));
    clone.setAttribute("height", String(height));
    const svgString = new XMLSerializer().serializeToString(clone);
    const url = URL.createObjectURL(new Blob([svgString], { type: "image/svg+xml;charset=utf-8" }));

    const image = new Image();
    image.onload = () => {
      const scale = 2; // export at 2x for a crisp raster
      const canvas = document.createElement("canvas");
      canvas.width = width * scale;
      canvas.height = height * scale;
      const context = canvas.getContext("2d");
      if (context) {
        context.fillStyle = "#fff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(blob => blob && downloadFile(blob, `${getFileName(title)}.png`, "image/png"));
      }
      URL.revokeObjectURL(url);
    };
    image.src = url;
  };

  const removeChart = () => {
    $figure.remove();
    charts = charts.filter(chart => chart.id !== id);
    updateDialogPosition();
  };

  $figure.querySelector("button.icon-download")?.addEventListener("click", downloadChartData);
  $figure.querySelector("button.icon-export")?.addEventListener("click", downloadChartPng);
  $figure.querySelector("button.icon-chart-bar")?.addEventListener("click", downloadChartSvg);
  $figure.querySelector("button.icon-trash")?.addEventListener("click", removeChart);
}

function changeViewColumns() {
  const columns = ensureEl<HTMLSelectElement>("chartsOverview__viewColumns").value;
  const $charts = ensureEl("chartsOverview__charts");
  $charts.style.gridTemplateColumns = `repeat(${columns}, 1fr)`;
  updateDialogPosition();
}

function updateDialogPosition() {
  Dialog.update("chartsOverview", { position: { my: "center", at: "center", of: "svg" } });
}

function handleClose() {
  Dialog.destroy("chartsOverview");
  findEl("chartsOverviewStyle")?.remove();
}

// config
const NEUTRAL_COLOR = "#ccc";
const EMPTY_NAME = "no";

const WIDTH = 800;
const Y_PADDING = 0.2;

const RESERVED_PX_PER_CHAR = 7;
const LABEL_GAP = 10;

function getTextMinWidth(entities: string[]): number {
  return (max(entities.map(name => name.length)) || 0) * RESERVED_PX_PER_CHAR;
}

function calculateLegendRows(groups: string[], availableWidth: number): number {
  if (!groups.length) return 0;
  const minWidth = LABEL_GAP + getTextMinWidth(groups);
  const maxInRow = Math.max(1, Math.floor(availableWidth / minWidth));
  return Math.ceil(groups.length / maxInRow);
}

function nameGetter(entity: CollectionKey) {
  return (i: string | number): string => (pack[entity] as NamedColored[])[+i]?.name || EMPTY_NAME;
}

function colorsGetter(entity: CollectionKey) {
  return (): Record<string, string> =>
    Object.fromEntries((pack[entity] as NamedColored[]).map(e => [e.name || EMPTY_NAME, e.color || NEUTRAL_COLOR]));
}

function biomeNameGetter(i: string | number): string {
  return options.map.biomes[+i]?.name || EMPTY_NAME;
}

function biomeColorsGetter(): Record<string, string> {
  return Object.fromEntries(options.map.biomes.map(({ name, color }) => [name, color]));
}

function koppenNameGetter(i: string | number): string {
  return Koppen.getLabel(KOPPEN_CODES[+i - 1]);
}

function koppenColorsGetter(): Record<string, string> {
  return Object.fromEntries(KOPPEN_CODES.map(code => [Koppen.getLabel(code), KOPPEN_CLASSES[code].color]));
}

// markets have no default name, so fall back to the center burg's name
function marketNameGetter(i: string | number): string {
  const market = Markets.get(+i);
  if (!market) return EMPTY_NAME;
  return market.name || pack.burgs[market.centerBurgId]?.name || `Market ${market.i}`;
}

function marketColorsGetter(): Record<string, string> {
  return Object.fromEntries((pack.markets || []).map(m => [marketNameGetter(m.i), m.color || NEUTRAL_COLOR]));
}

function goodNameGetter(i: string | number): string {
  return Goods.get(+i)?.name || EMPTY_NAME;
}

function goodColorsGetter(): Record<string, string> {
  return Object.fromEntries(options.map.goods.map(g => [g.name || EMPTY_NAME, g.color || NEUTRAL_COLOR]));
}

function getCellProductionByGood(cellId: number, rural: Record<number, number>[]): Record<number, number> {
  const produced = { ...rural[cellId] };
  const burgId = pack.cells.burg[cellId];
  if (burgId) {
    const urban = Production.getBurgProduction(pack.burgs[burgId]);
    for (const [goodId, units] of Object.entries(urban)) produced[+goodId] = (produced[+goodId] || 0) + units;
  }
  return produced;
}

function getUrbanPopulation(cellId: number): number {
  const burgId = pack.cells.burg[cellId];
  if (!burgId) return 0;
  const populationPoints = pack.burgs[burgId].population || 0;
  return populationPoints * options.map.units.population.scale * options.map.units.population.urbanization.rate;
}

function getRuralPopulation(cellId: number): number {
  return pack.cells.pop[cellId] * options.map.units.population.scale;
}

export function prepareChartLayout(
  data: ChartDatum[],
  sorting: SortMode,
  groupSorting: SortMode,
  normalize: boolean,
  naturalGroups?: string[]
): {
  sortedData: ChartDatum[];
  entities: string[];
  legendGroups: string[];
  segments: BarSegment[];
} {
  const entityOrder = new Map<string, number>();
  const groupOrder = new Map<string, number>();
  const entitySum: Record<string, number> = {};
  const groupSum: Record<string, number> = {};

  if (naturalGroups) {
    for (const group of naturalGroups) {
      if (!groupOrder.has(group)) groupOrder.set(group, groupOrder.size);
    }
  }

  for (const { name, group, value } of data) {
    if (!entityOrder.has(name)) entityOrder.set(name, entityOrder.size);
    if (!groupOrder.has(group)) groupOrder.set(group, groupOrder.size);
    entitySum[name] = (entitySum[name] || 0) + value;
    groupSum[group] = (groupSum[group] || 0) + value;
  }

  const compareEntities = (a: string, b: string): number => {
    if (sorting === "name") return b.localeCompare(a); // reversed: first entry sits at the bottom
    if (sorting === "value") return entitySum[a] - entitySum[b] || b.localeCompare(a);
    return (entityOrder.get(a) ?? 0) - (entityOrder.get(b) ?? 0);
  };

  const compareGroupNames = (a: string, b: string): number => {
    if (groupSorting === "name") return a.localeCompare(b);
    if (groupSorting === "value") return groupSum[b] - groupSum[a] || a.localeCompare(b);
    return (groupOrder.get(a) ?? 0) - (groupOrder.get(b) ?? 0);
  };

  const compareSegments = (a: ChartDatum, b: ChartDatum): number => {
    if (groupSorting === "value") {
      return Math.abs(b.value) - Math.abs(a.value) || b.value - a.value || compareGroupNames(a.group, b.group);
    }
    return compareGroupNames(a.group, b.group);
  };

  const sortedData = [...data].sort((a, b) => {
    if (a.name !== b.name) return compareEntities(a.name, b.name);
    return compareSegments(a, b);
  });

  const entities = [...entityOrder.keys()].sort(compareEntities);
  const legendGroups = [...new Set(data.map(d => d.group))].sort(compareGroupNames);

  const byEntity = new Map<string, ChartDatum[]>();
  for (const item of sortedData) {
    const list = byEntity.get(item.name);
    if (list) list.push(item);
    else byEntity.set(item.name, [item]);
  }

  const segments: BarSegment[] = [];
  for (const entity of entities) {
    const row = byEntity.get(entity);
    if (!row) continue;

    const rowTotal = sum(row, d => d.value);
    const normTotal = normalize ? sum(row, d => Math.abs(d.value)) : 1;
    let pos = 0;
    let neg = 0;

    for (const item of row) {
      if (item.value === 0 || (normalize && normTotal === 0)) continue;
      const step = normalize ? item.value / normTotal : item.value;
      const x0 = step > 0 ? pos : neg + step;
      const x1 = step > 0 ? pos + step : neg;
      if (step > 0) pos = x1;
      else neg = x0;

      const share = rowTotal ? item.value / rowTotal : 0;
      segments.push({ ...item, x0, x1, share });
    }
  }

  return { sortedData, entities, legendGroups, segments };
}

export const ChartsOverview = { open };
