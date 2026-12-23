import { Coastline } from "@/model/physical/coastline-generator";
import { Rivers } from "@/model/physical/river-generator";
import type { Burg } from "@/model/political/burgs-generator";
import { getKmInDistanceUnit } from "@/model/units";
import { findEl } from "@/utils/node-utils";
import type { WaterSurvey } from "./water-context-types";
import { type Geography, prepareGeography, type SurveyRequest } from "./water-map";
import { WATER_SURVEY_RADIUS_M } from "./water-survey";

function readBoundaries() {
  // Saved maps can retain a different outline from the current coastline generator.
  return pack.features
    .filter(feature => feature && feature.type !== "ocean")
    .map(feature => ({
      id: feature.i,
      kind: feature.type as "island" | "lake",
      path: findEl(`feature_${feature.i}`)?.getAttribute("d") ?? Coastline.getFeaturePath(feature)
    }))
    .filter(boundary => boundary.path);
}

function snapshot(): Geography {
  const { width, height } = options.map.graph;
  const { p, h, r, fl, f } = pack.cells;
  const xy = new Float64Array(p.length * 2);
  for (let i = 0; i < p.length; i++) {
    xy[2 * i] = p[i][0];
    xy[2 * i + 1] = p[i][1];
  }
  return {
    graph: { width, height },
    cells: { xy, h: h?.slice(), r: r?.slice(), fl: fl?.slice(), f: f.slice() },
    rivers: (pack.rivers ?? []).map(river => ({
      ...river,
      cells: river.cells?.slice(),
      points: river.points?.map(([x, y]) => [x, y])
    })),
    boundaries: readBoundaries(),
    oceans: pack.features.filter(f => f?.type === "ocean").map(f => f.i)
  };
}

// Editors may change an anchor, discharge or width in place.
function riversChanged(data: Geography) {
  const { cells, rivers = [] } = pack;
  if (rivers.length !== data.rivers.length) return true;
  for (let i = 0; i < rivers.length; i++) {
    const a = rivers[i],
      b = data.rivers[i];
    if (
      a.i !== b.i ||
      a.widthFactor !== b.widthFactor ||
      a.sourceWidth !== b.sourceWidth ||
      a.cells?.length !== b.cells?.length ||
      a.points?.length !== b.points?.length
    )
      return true;
    for (let j = 0; j < (a.cells?.length ?? 0); j++) {
      const c = a.cells[j];
      if (
        c !== b.cells[j] ||
        cells.fl?.[c] !== data.cells.fl?.[c] ||
        cells.h?.[c] !== data.cells.h?.[c] ||
        cells.r?.[c] !== data.cells.r?.[c]
      )
        return true;
      const point = cells.p[c];
      if (point && (point[0] !== data.cells.xy[2 * c] || point[1] !== data.cells.xy[2 * c + 1])) return true;
      if (a.points?.[j]?.[0] !== b.points?.[j]?.[0] || a.points?.[j]?.[1] !== b.points?.[j]?.[1]) return true;
    }
  }
  return false;
}

export async function surveyBurgWater(
  burg: Burg,
  omittedRiverIds: number[] = [],
  radiusM?: number,
  requiredRiverId?: string,
  requiredShore?: { kind: "ocean" | "lake"; featureId?: string }
): Promise<WaterSurvey> {
  const kmPerUnit = getKmInDistanceUnit();
  if (!kmPerUnit)
    return {
      waterContext: {
        version: 1,
        status: "unknown-units",
        sourceUnit: options.map.units.distance.unit
      }
    };
  const request: SurveyRequest = {
    burg: { x: burg.x, y: burg.y },
    metresPerMapUnit: options.map.units.distance.scale * kmPerUnit * 1000,
    baseRadius: radiusM ?? WATER_SURVEY_RADIUS_M,
    omittedRiverIds,
    requiredRiverId,
    requiredShore
  };
  return getMap().survey(request);
}

interface Pending {
  resolve: (survey: WaterSurvey) => void;
  reject: (error: Error) => void;
  request: SurveyRequest;
}

class SurveyMap {
  private features = pack.features;
  private cells = pack.cells;
  private featureKinds = pack.features.map(feature => feature?.type);
  private oceanCells = pack.cells.f;
  private points = pack.cells.p;
  private data = snapshot();
  private worker?: Worker;
  private local?: ReturnType<typeof prepareGeography>;
  private cache = new Map<string, Promise<WaterSurvey>>();
  private pending = new Map<number, Pending>();
  private next = 0;
  private paths = findEl("featurePaths");
  private observer?: MutationObserver;
  private dirty = false;

  constructor() {
    if (this.paths && typeof MutationObserver !== "undefined" && this.paths instanceof Element) {
      this.observer = new MutationObserver(() => {
        this.dirty = true;
      });
      this.observer.observe(this.paths, { subtree: true, childList: true, attributeFilter: ["d", "id"] });
    }
    if (typeof Worker === "undefined") return;
    try {
      const worker = new Worker(new URL("./water.worker.ts", import.meta.url), { type: "module" });
      this.worker = worker;
      worker.onmessage = ({ data }) => {
        const job = this.pending.get(data.id);
        if (!job) return;
        this.pending.delete(data.id);
        if (data.error) job.reject(new Error(data.error));
        else job.resolve(data.survey);
      };
      worker.onerror = () => this.fallback();
      worker.onmessageerror = () => this.fallback();
      worker.postMessage({ geography: this.data });
    } catch {
      this.fallback();
    }
  }

  valid() {
    const { width, height } = options.map.graph;
    if (
      this.features !== pack.features ||
      this.cells !== pack.cells ||
      this.oceanCells !== pack.cells.f ||
      this.points !== pack.cells.p ||
      this.featureKinds.length !== pack.features.length ||
      this.featureKinds.some((kind, i) => kind !== pack.features[i]?.type) ||
      width !== this.data.graph.width ||
      height !== this.data.graph.height ||
      this.dirty ||
      this.observer?.takeRecords().length
    )
      return false;
    if (this.observer) {
      if (this.paths !== findEl("featurePaths")) return false;
    } else {
      const paths = readBoundaries();
      if (paths.length !== this.data.boundaries.length || paths.some((p, i) => p.path !== this.data.boundaries[i].path))
        return false;
    }
    if (this.data.oceans.length > 1) {
      const { p, f } = pack.cells;
      for (let i = 0; i < f.length; i++) {
        if (
          f[i] !== this.data.cells.f[i] ||
          p[i][0] !== this.data.cells.xy[2 * i] ||
          p[i][1] !== this.data.cells.xy[2 * i + 1]
        )
          return false;
      }
    }
    return !riversChanged(this.data);
  }

  dispose() {
    this.observer?.disconnect();
    this.worker?.terminate();
    for (const job of this.pending.values()) job.reject(new Error("The map changed during the water survey"));
    this.pending.clear();
  }

  private runLocal(job: Pending) {
    try {
      this.local ??= prepareGeography(this.data, Rivers);
      job.resolve(this.local(job.request));
    } catch (error) {
      job.reject(error as Error);
    }
  }

  private fallback() {
    this.worker?.terminate();
    this.worker = undefined;
    for (const job of this.pending.values()) this.runLocal(job);
    this.pending.clear();
  }

  survey(request: SurveyRequest) {
    const key = JSON.stringify(request);
    const hit = this.cache.get(key);
    if (hit) return hit;
    const result = new Promise<WaterSurvey>((resolve, reject) => {
      const job = { request, resolve, reject };
      if (!this.worker) return this.runLocal(job);
      const id = ++this.next;
      this.pending.set(id, job);
      try {
        this.worker.postMessage({ id, request });
      } catch {
        this.fallback();
      }
    });
    if (this.cache.size >= 64) this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(key, result);
    result.catch(() => {
      if (this.cache.get(key) === result) this.cache.delete(key);
    });
    return result;
  }
}

let current: SurveyMap | undefined;
function getMap() {
  if (!current?.valid()) {
    current?.dispose();
    current = new SurveyMap();
  }
  return current;
}

export function prepareWater() {
  current?.dispose();
  current = undefined;
  if (
    typeof Worker !== "undefined" &&
    getKmInDistanceUnit() &&
    options.map.burgs.groups.some(g => g.preview === "settlemaker")
  )
    getMap();
}
