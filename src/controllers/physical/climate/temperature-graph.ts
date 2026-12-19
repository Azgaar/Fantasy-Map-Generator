// The climate of a burg: the twelve months of its cell, with the current date marked
import {
  axisBottom,
  axisLeft,
  axisRight,
  curveMonotoneX,
  line,
  max,
  min,
  range,
  scaleBand,
  scaleLinear,
  select
} from "d3";
import { KOPPEN_CLASSES } from "@/data/koppen";
import { Climate } from "@/model/physical/climate/climate";
import { Koppen } from "@/model/physical/climate/koppen";
import { Dates, YEAR_DAYS } from "@/model/story/dates";
import { Lore } from "@/model/story/lore";
import { convertTemperature, getPrecipitation, getTemperatureLikeness } from "@/model/units";
import { Dialog } from "@/ui/dialog/dialog";
import { Tooltip } from "@/ui/hover-tooltip";
import { t } from "@/utils/i18n";
import { ensureEl } from "@/utils/node-utils";
import { rn } from "@/utils/number-utils";

const DIALOG_ID = "temperatureGraph";
const MARGIN = { top: 12, right: 56, bottom: 26, left: 52 };
const HEIGHT = 260;
const COLORS = { day: "#d7301f", mean: "orange", night: "#2b3f9e", rain: "#a3c1ea" };

function open(burgId: number): void {
  const burg = pack.burgs[burgId];
  const gridCell = pack.cells.g[burg.cell];
  const { temperature, precipitation } = Climate.getMonths(gridCell);
  const ranges = Climate.getDailyRanges(gridCell);
  const day = temperature.map((value, month) => value + ranges[month] / 2);
  const night = temperature.map((value, month) => value - ranges[month] / 2);
  const annual = { temp: grid.cells.temp[gridCell], prec: grid.cells.prec[gridCell] };
  const place = getTemperatureLikeness(annual.temp);
  const months = temperature.map((_, month) => Dates.monthName(month + 1, undefined, true));
  const code = Koppen.getClass(burg.cell);
  const { name, color } = KOPPEN_CLASSES[code];
  const width = Math.min(560, window.innerWidth - 160);

  Dialog.destroy(DIALOG_ID);
  ensureEl("dialogs").insertAdjacentHTML(
    "beforeend",
    /* html */ `<div id="${DIALOG_ID}" class="dialog">
      <style>
        #${DIALOG_ID} svg { display: block; }
        #${DIALOG_ID} .grid { pointer-events: none; }
        #${DIALOG_ID} .grid line { stroke: #999; stroke-opacity: 0.35; shape-rendering: crispEdges; }
        #${DIALOG_ID} .grid path { stroke-width: 0; }
        #${DIALOG_ID} .info, #${DIALOG_ID} .keys {
          display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.2em 1.4em;
          width: 0; min-width: 100%; box-sizing: border-box; padding: 0 ${MARGIN.right}px 0 ${MARGIN.left}px;
        }
        #${DIALOG_ID} .info { justify-content: space-between; margin: 0.3em 0; }
        #${DIALOG_ID} .keys { justify-content: center; margin: 0.4em 0 0.2em; }
        #${DIALOG_ID} .keys, #${DIALOG_ID} .muted { font-size: 0.9em; color: #666; }
        #${DIALOG_ID} i { display: inline-block; margin-right: 0.3em; vertical-align: middle; }
        #${DIALOG_ID} i.box { width: 0.8em; height: 0.8em; }
        #${DIALOG_ID} i.line { width: 1.4em; height: 3px; border-radius: 2px; }
      </style>
      <div class="info">
        <span><i class="box" style="background: ${color}"></i><b>${name}</b> <span class="muted">${code}</span></span>
        <span class="muted">${t("Average yearly temperature is like in {{place}}", { place })}</span>
      </div>
      <div class="info">
        <span>${t("Annual mean temperature")}: <b>${convertTemperature(annual.temp)}</b></span>
        <span>${t("Annual mean precipitation")}: <b>${getPrecipitation(annual.prec)}</b></span>
      </div>
      <svg width="${width + MARGIN.left + MARGIN.right}" height="${HEIGHT + MARGIN.top + MARGIN.bottom}"></svg>
      <div class="keys">
        <span><i class="line" style="background: ${COLORS.day}"></i>${t("Day temperature")}</span>
        <span><i class="line" style="background: ${COLORS.mean}"></i>${t("Mean temperature")}</span>
        <span><i class="line" style="background: ${COLORS.night}"></i>${t("Night temperature")}</span>
        <span><i class="box" style="background: ${COLORS.rain}"></i>${t("Precipitation")}</span>
      </div>
    </div>`
  );

  const x = scaleBand<number>()
    .domain(months.map((_, month) => month))
    .range([0, width])
    .padding(0.25);
  const coldest = Math.min(0, Math.floor(min(night)! / 5) * 5);
  const hottest = Math.max(coldest + 10, Math.ceil(max(day)! / 5) * 5);
  const fives = range(coldest, hottest + 1, 5);
  const degrees = scaleLinear().domain([coldest, hottest]).range([HEIGHT, 0]);
  const rain = scaleLinear()
    .domain([0, Math.max(50, max(precipitation)! * 1.1)])
    .range([HEIGHT, 0])
    .nice(5);
  const middle = (month: number) => x(month)! + x.bandwidth() / 2;

  const chart = select(`#${DIALOG_ID} svg`).append("g").attr("transform", `translate(${MARGIN.left}, ${MARGIN.top})`);
  chart
    .append("g")
    .attr("fill", COLORS.rain)
    .selectAll("rect")
    .data(precipitation)
    .join("rect")
    .attr("x", (_, month) => x(month)!)
    .attr("y", value => rain(value))
    .attr("width", x.bandwidth())
    .attr("height", value => HEIGHT - rain(value))
    .each(function (value, month) {
      select(this).on("mousemove", () => {
        Tooltip.show(`${t("Precipitation")}, ${Dates.monthName(month + 1)}: ${rn(value)} mm`, this as Element);
      });
    });

  chart
    .append("g")
    .attr("class", "grid")
    .call(
      axisLeft(degrees)
        .tickValues(fives)
        .tickSize(-width)
        .tickFormat(() => "")
    );

  if (coldest < 0) {
    chart.append("line").attr("x2", width).attr("y1", degrees(0)).attr("y2", degrees(0)).attr("stroke", "gray");
  }

  const curve = line<number>()
    .curve(curveMonotoneX)
    .x((_, month) => middle(month))
    .y(value => degrees(value));
  type Values = { month: string; temp: string };
  const drawCurve = (data: number[], color: string, tip: (values: Values) => string) => {
    chart.append("path").attr("d", curve(data)).attr("fill", "none").attr("stroke", color).attr("stroke-width", 2.5);
    chart
      .append("g")
      .attr("fill", color)
      .selectAll("circle")
      .data(data)
      .join("circle")
      .attr("cx", (_, month) => middle(month))
      .attr("cy", value => degrees(value))
      .attr("r", 3.5)
      .each(function (value, month) {
        select(this).on("mousemove", () => {
          const values = { month: Dates.monthName(month + 1), temp: convertTemperature(value) };
          Tooltip.show(tip(values), this as Element);
        });
      });
  };
  drawCurve(night, COLORS.night, values => t("Average night temperature in {{month}}: {{temp}}", values));
  drawCurve(temperature, COLORS.mean, values => t("Average mean temperature in {{month}}: {{temp}}", values));
  drawCurve(day, COLORS.day, values => t("Average day temperature in {{month}}: {{temp}}", values));

  // the current date
  const today = rn(((Lore.getDay() + 0.5) / YEAR_DAYS) * width, 1);
  chart
    .append("line")
    .attr("x1", today)
    .attr("x2", today)
    .attr("y2", HEIGHT)
    .attr("stroke", "#444")
    .attr("stroke-dasharray", "3 3");

  chart
    .append("g")
    .attr("transform", `translate(0, ${HEIGHT})`)
    .call(
      axisBottom(x)
        .tickFormat(month => months[month])
        .tickSizeOuter(0)
    );
  chart.append("g").call(
    axisLeft(degrees)
      .tickValues(fives)
      .tickFormat(value => convertTemperature(+value))
  );
  chart
    .append("g")
    .attr("transform", `translate(${width}, 0)`)
    .call(
      axisRight(rain)
        .ticks(5)
        .tickFormat(value => `${value} mm`)
    );

  Dialog.open(DIALOG_ID, {
    title: t("Climate of {{- burg}}", { burg: burg.name }),
    resizable: false,
    position: { my: "center", at: "center", of: "svg" },
    onRefresh: () => {
      if (pack.burgs[burgId] && !pack.burgs[burgId].removed) open(burgId); // its climate may have changed
    }
  });
}

export const TemperatureGraph = { open };
