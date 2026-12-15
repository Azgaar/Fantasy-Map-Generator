// The climate of a burg: the twelve months of its cell, with the current date marked
import { axisBottom, axisLeft, axisRight, curveMonotoneX, line, max, min, scaleBand, scaleLinear, select } from "d3";
import { Climate } from "@/model/physical/climate/climate";
import { Koppen } from "@/model/physical/climate/koppen";
import { Dates } from "@/model/story/dates";
import { Lore } from "@/model/story/lore";
import { convertTemperature } from "@/model/units";
import { Dialog } from "@/ui/dialog/dialog";
import { Tooltip } from "@/ui/hover-tooltip";
import { t } from "@/utils/i18n";
import { ensureEl } from "@/utils/node-utils";
import { rn } from "@/utils/number-utils";

const DIALOG_ID = "temperatureGraph";
const MARGIN = { top: 12, right: 56, bottom: 26, left: 52 };
const HEIGHT = 260;
const YEAR_DAYS = 365;

function open(burgId: number): void {
  const burg = pack.burgs[burgId];
  const { temperature, precipitation } = Climate.getMonths(pack.cells.g[burg.cell]);
  const months = temperature.map((_, month) => Dates.monthName(month + 1, undefined, true));
  const width = Math.min(560, window.innerWidth - 160);

  Dialog.destroy(DIALOG_ID);
  ensureEl("dialogs").insertAdjacentHTML(
    "beforeend",
    /* html */ `<div id="${DIALOG_ID}" class="dialog">
      <style>
        #${DIALOG_ID} svg { display: block; }
        #${DIALOG_ID} .grid line { stroke: lightgrey; stroke-opacity: 0.5; shape-rendering: crispEdges; }
        #${DIALOG_ID} .grid path { stroke-width: 0; }
      </style>
      <svg width="${width + MARGIN.left + MARGIN.right}" height="${HEIGHT + MARGIN.top + MARGIN.bottom}"></svg>
      <div style="text-align: center; margin-top: 0.3em">${Koppen.getLabel(Koppen.getClass(burg.cell))}</div>
    </div>`
  );

  const x = scaleBand<number>()
    .domain(months.map((_, month) => month))
    .range([0, width])
    .padding(0.25);
  const coldest = Math.min(0, Math.floor(min(temperature)! / 5) * 5);
  const hottest = Math.max(coldest + 10, Math.ceil(max(temperature)! / 5) * 5);
  const degrees = scaleLinear().domain([coldest, hottest]).range([HEIGHT, 0]);
  const rain = scaleLinear()
    .domain([0, Math.max(50, max(precipitation)! * 1.1)])
    .range([HEIGHT, 0])
    .nice(5);
  const middle = (month: number) => x(month)! + x.bandwidth() / 2;

  const chart = select(`#${DIALOG_ID} svg`).append("g").attr("transform", `translate(${MARGIN.left}, ${MARGIN.top})`);
  chart
    .append("g")
    .attr("class", "grid")
    .call(
      axisLeft(degrees)
        .ticks(6)
        .tickSize(-width)
        .tickFormat(() => "")
    );

  chart
    .append("g")
    .attr("fill", "#5b8fd9")
    .attr("fill-opacity", 0.65)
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

  if (coldest < 0) {
    chart.append("line").attr("x2", width).attr("y1", degrees(0)).attr("y2", degrees(0)).attr("stroke", "gray");
  }

  const curve = line<number>()
    .curve(curveMonotoneX)
    .x((_, month) => middle(month))
    .y(value => degrees(value));
  chart
    .append("path")
    .attr("d", curve(temperature))
    .attr("fill", "none")
    .attr("stroke", "orange")
    .attr("stroke-width", 2.5);
  chart
    .append("g")
    .attr("fill", "orange")
    .selectAll("circle")
    .data(temperature)
    .join("circle")
    .attr("cx", (_, month) => middle(month))
    .attr("cy", value => degrees(value))
    .attr("r", 3.5)
    .each(function (value, month) {
      select(this).on("mousemove", () => {
        const values = { month: Dates.monthName(month + 1), temp: convertTemperature(value) };
        Tooltip.show(t("Average mean temperature in {{month}}: {{temp}}", values), this as Element);
      });
    });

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
      .ticks(6)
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
    position: { my: "center", at: "center", of: "svg" }
  });
}

export const TemperatureGraph = { open };
