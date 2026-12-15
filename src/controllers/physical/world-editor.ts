// The World Editor: the Map's size and place on the globe. The climate follows them
import { type GeoProjection, geoGraticule, geoOrthographic, geoPath } from "d3";
import { EARTH_LAND } from "@/data/earth-land";
import { Options } from "@/model/options/options-model";
import { Pins } from "@/model/options/pins";
import { Coordinates } from "@/model/physical/coordinates";
import { getKmInDistanceUnit } from "@/model/units";
import { App } from "@/ui/app-commands";
import { Dialog } from "@/ui/dialog/dialog";
import { checkbox } from "@/ui/elements/checkbox";
import { bindPinIcons } from "@/ui/pin-icons";
import { sentences, t } from "@/utils/i18n";
import { ensureEl, findEl } from "@/utils/node-utils";
import { minmax, rn } from "@/utils/number-utils";
import { round } from "@/utils/string-utils";

type SliderInput = HTMLElement & { value: string; valueAsNumber: number };
type Key = "mapSize" | "latitude" | "longitude";

const DIALOG_ID = "worldEditor";
const KEYS: Key[] = ["mapSize", "latitude", "longitude"];
const RADIUS = 100; // the globe's radius in its own units
// Earth's land as GeoJSON, parsed once
const EARTH: GeoJSON.MultiPolygon = {
  type: "MultiPolygon",
  coordinates: EARTH_LAND.split(",").map(ring => {
    const numbers = ring.trim().split(/\s+/).map(Number);
    const points = numbers.flatMap((_, i) => (i % 2 ? [] : [[numbers[i], numbers[i + 1]]]));
    return [[...points, points[0]]];
  })
};
const PRESETS = [
  { id: "whole", label: () => t("Whole world"), mapSize: 100, latitude: 50 },
  { id: "northern", label: () => t("Northern"), mapSize: 33, latitude: 25 },
  { id: "tropical", label: () => t("Tropical"), mapSize: 33, latitude: 50 },
  { id: "southern", label: () => t("Southern"), mapSize: 33, latitude: 75 }
];

class WorldEditorController {
  private dragged: GeoProjection | null = null; // the globe stays still while the Map is dragged on it

  open(): void {
    if (options.app.mode) return;
    this.render();
    this.draw();

    Dialog.open(DIALOG_ID, {
      title: t("World Editor"),
      position: { my: "right top", at: "right-10 top+10", of: window },
      buttons: [{ label: t("Apply"), onClick: App.updateWorld, tip: t("Apply current settings to the map") }],
      footer: /* html */ `<div data-tip="${t("Automatically update world on input changes and button clicks")}">
        ${checkbox("worldAutoChange", `<i>${t("auto-apply changes")}</i>`, "checked")}
      </div>`
    });
  }

  private draw(): void {
    const values = options.map.geography;
    for (const slider of ensureEl("worldSettings").querySelectorAll<SliderInput>("slider-input")) {
      slider.value = String(values[slider.dataset.key as Key]);
    }
    this.drawArea();
  }

  private render(): void {
    Dialog.destroy(DIALOG_ID);
    ensureEl("dialogs").insertAdjacentHTML("beforeend", this.getHtml());

    const settings = ensureEl("worldSettings");
    settings.addEventListener("input", this.onSettingInput);
    settings.addEventListener("change", this.onSettingInput);
    ensureEl("worldPreset").addEventListener("change", this.onPreset);
    ensureEl("worldGlobe").addEventListener("pointerdown", this.onGlobeDrag);
    bindPinIcons(ensureEl(DIALOG_ID), key =>
      KEYS.includes(key as Key) ? options.map.geography[key as Key] : undefined
    );
  }

  private getHtml(): string {
    const setting = (key: Key, label: string, tip: string, range: string): string => /* html */ `
      <tr data-tip="${tip}">
        <td><i data-locked="0" id="lock_${key}" class="icon-lock-open"></i></td>
        <td>${label}</td>
        <td><slider-input data-key="${key}" ${range}></slider-input></td>
      </tr>
      <tr class="info" data-tip="${tip}"><td colspan="3" id="${key}Readout"></td></tr>`;
    const info = (id: string, tip: string): string =>
      `<tr class="info" data-tip="${tip}"><td colspan="3" id="${id}"></td></tr>`;

    return /* html */ `<div id="${DIALOG_ID}" class="dialog stable">
      <style>
        #${DIALOG_ID} > div { width: auto; }
        #worldSettings { border-collapse: collapse; }
        #worldSettings td { padding: 0.15em 0.3em; white-space: nowrap; }
        #worldSettings td:first-child { padding-right: 0; }
        #worldSettings tr:not(.info) td:nth-child(2) { width: 4.5em; }
        #${DIALOG_ID} i[data-locked] { color: #626573; font-size: 0.8em; cursor: pointer; }
        #worldSettings input[type="range"] { width: 9em; }
        #worldSettings input[type="number"] { width: 3.6em; }
        #worldSettings .info td { color: #666; font-size: 0.9em; padding: 0 0.3em 0.3em 1.4em; }
        #worldSettings .globe td { padding: 0.3em 0 0; text-align: center; color: #666; font-size: 0.9em; }
        #worldGlobe { display: inline-block; cursor: grab; touch-action: none; }
        #worldGlobe.dragging { cursor: grabbing; }
      </style>
      <table id="worldSettings">
        <tr>
          <td></td>
          <td>${t("Preset")}</td>
          <td>
            <select id="worldPreset">
              ${PRESETS.map(preset => `<option value="${preset.id}">${preset.label()}</option>`).join("")}
              <option value="custom" disabled>${t("Custom")}</option>
            </select>
          </td>
        </tr>
        ${setting("mapSize", t("Map size"), t("Set map size relative to the world size"), 'min="1" max="100" step="0.1"')}
        ${info(
          "worldMeridian",
          sentences(
            t("Length of Meridian. Almost half of the equator length"),
            t("Fantasy world Meridian length relative to real-world Earth (20k km)")
          )
        )}
        ${setting(
          "latitude",
          t("Latitudes"),
          t("Set a North-South map shift, set to 50 to make map center lie on Equator"),
          'min="0" max="100" step="0.1"'
        )}
        ${setting(
          "longitude",
          t("Longitudes"),
          t("Set a West-East map shift, set to 50 to make map center lie on Prime meridian"),
          'min="0" max="100" step="0.1"'
        )}
        <tr class="globe">
          <td colspan="3">
            <svg id="worldGlobe" width="19em" height="19em" viewBox="-2 -2 204 204" data-tip="${t("Drag to move the map")}">
              <path class="sphere" fill="#e6eef5" stroke="#333" stroke-width="1" />
              <path class="earth" fill="#c9d3bd" />
              <path class="graticule" fill="none" stroke="#333" stroke-width="0.25" />
              <path class="area" fill="#fff" fill-opacity="0.5" stroke="#333" stroke-width="1.4" />
            </svg>
            <div>${t("Earth reference")}</div>
          </td>
        </tr>
      </table>
    </div>`;
  }

  /** a slider writes its value straight into `options.map` and the globe shows it while it moves. Let go, it is pinned for the next map */
  private readonly onSettingInput = (event: Event): void => {
    const slider = event.target as SliderInput;
    const key = slider.dataset.key as Key;
    if (slider.localName !== "slider-input" || !KEYS.includes(key)) return; // the inputs inside it report through it

    options.map.geography[key] = slider.valueAsNumber;
    this.drawArea();
    if (event.type !== "change") return;
    Pins.set(key, slider.valueAsNumber);
    this.applyChange();
  };

  private readonly onPreset = (event: Event): void => {
    const preset = PRESETS.find(({ id }) => id === (event.target as HTMLSelectElement).value);
    if (!preset) return;
    const { mapSize, latitude } = preset;
    Object.assign(options.map.geography, { mapSize, latitude });
    Pins.set("mapSize", mapSize);
    Pins.set("latitude", latitude);
    this.draw();
    this.applyChange();
  };

  /** the Map's centre follows the pointer over a globe that holds still until the drag ends */
  private readonly onGlobeDrag = (event: PointerEvent): void => {
    const globe = event.currentTarget as SVGSVGElement;
    globe.setPointerCapture(event.pointerId);
    globe.classList.add("dragging");
    this.dragged = getProjection();
    let moved = false;

    const move = (moveEvent: PointerEvent) => {
      const point = new DOMPoint(moveEvent.clientX, moveEvent.clientY).matrixTransform(globe.getScreenCTM()!.inverse());
      const at = this.dragged?.invert?.([point.x, point.y]);
      if (!at) return;
      moved = true;
      setCentre(at[0], at[1]);
      this.draw();
    };
    const end = () => {
      globe.removeEventListener("pointermove", move);
      globe.removeEventListener("pointerup", end);
      globe.removeEventListener("pointercancel", end);
      globe.classList.remove("dragging");
      this.dragged = null;
      if (!moved) return;
      const { latitude, longitude } = options.map.geography;
      Pins.set("latitude", latitude);
      Pins.set("longitude", longitude);
      this.draw();
      this.applyChange();
    };
    globe.addEventListener("pointermove", move);
    globe.addEventListener("pointerup", end);
    globe.addEventListener("pointercancel", end);
  };

  /** a change applies at once while auto-apply is ticked, on the Apply button otherwise */
  private applyChange(): void {
    Options.save();
    if (findEl<HTMLInputElement>("worldAutoChange")?.checked) App.updateWorld();
  }

  /** the Map's place on the globe, and its size in numbers */
  private drawArea(): void {
    Coordinates.calculate(); // the lat/lon box is derived from size and shifts
    const { width, height } = options.map.graph;
    const { unit, scale } = options.map.units.distance;
    const { mapSize, latitude } = options.map.geography;
    const mc = options.map.geography.coordinates;
    const meridian = (height * 100) / mapSize; // px from pole to pole
    const earthShare = (meridian * scale * getKmInDistanceUnit()) / 200; // percent of 20k km; 0 for a custom unit

    ensureEl("mapSizeReadout").textContent =
      `${rn(mc.latT)}° × ${rn(mc.lonT)}° = ${rn(width * scale)} × ${rn(height * scale)} ${unit}`;
    ensureEl("latitudeReadout").textContent = `${formatLatitude(mc.latN)} – ${formatLatitude(mc.latS)}`;
    ensureEl("longitudeReadout").textContent = `${formatLongitude(mc.lonW)} – ${formatLongitude(mc.lonE)}`;
    `${rn(width * scale)} × ${rn(height * scale)} ${unit} (${width} × ${height} px)`;
    ensureEl("worldMeridian").textContent =
      `${t("Meridian")}: ${rn(meridian * scale)} ${unit}${earthShare ? ` = ${rn(earthShare)}% 🌏` : ""}`;

    const preset = PRESETS.find(one => one.mapSize === mapSize && one.latitude === latitude);
    ensureEl<HTMLSelectElement>("worldPreset").value = preset?.id ?? "custom";

    const projection = this.dragged ?? getProjection();
    const path = geoPath(projection);
    const area = geoGraticule().extent([
      [mc.lonW, mc.latN],
      [mc.lonE, mc.latS]
    ]);
    const globe = ensureEl("worldGlobe");
    globe.querySelector(".area")?.setAttribute("d", round(path(area.outline()) ?? ""));
    if (this.dragged) return; // the globe holds still while the Map is dragged on it
    globe.querySelector(".sphere")?.setAttribute("d", round(path({ type: "Sphere" }) ?? ""));
    globe.querySelector(".earth")?.setAttribute("d", round(path(EARTH) ?? ""));
    globe.querySelector(".graticule")?.setAttribute("d", round(path(geoGraticule().step([30, 30])()) ?? ""));
  }
}

export const WorldEditor = new WorldEditorController();

/** an orthographic globe turned to face the Map, tilted less than the Map's latitude so a pole stays in sight */
function getProjection(): GeoProjection {
  const { latN, latS, lonW, lonE } = options.map.geography.coordinates;
  return geoOrthographic()
    .translate([RADIUS, RADIUS])
    .scale(RADIUS)
    .clipAngle(90)
    .rotate([-(lonW + lonE) / 2, (-(latN + latS) / 2) * 0.6]);
}

/** move the Map's centre to a point on the globe, keeping its size: the shifts are what is stored */
function setCentre(longitude: number, latitude: number): void {
  const { latT, lonT } = options.map.geography.coordinates;
  const latN = minmax(latitude + latT / 2, -90 + latT, 90);
  const lonE = minmax(longitude + lonT / 2, -180 + lonT, 180);
  options.map.geography.latitude = latT >= 180 ? 50 : rn(((90 - latN) / (180 - latT)) * 100, 1);
  options.map.geography.longitude = lonT >= 360 ? 50 : rn(((180 - lonE) / (360 - lonT)) * 100, 1);
}

function formatLatitude(value: number): string {
  return `${Math.abs(rn(value))}°${value >= 0 ? "N" : "S"}`;
}

function formatLongitude(value: number): string {
  return `${Math.abs(rn(value))}°${value >= 0 ? "E" : "W"}`;
}
