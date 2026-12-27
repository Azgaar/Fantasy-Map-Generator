import Alea from "alea";
import { curveBasis, curveCatmullRom, line, mean, min, sum } from "d3";
import type { Label } from "@/model/annotations/labels-generator";
import { Pack } from "@/model/graph/pack-generator";
import type { Point } from "@/model/graph/voronoi";
import { Toponyms } from "@/model/society/names/toponyms-generator";
import type { Meaning, Named } from "@/types/names";
import { replaceWholeWord } from "@/utils/language-utils";
import { log } from "@/utils/logger";
import { rn } from "@/utils/number-utils";
import { meander, projectToNearestEdge } from "@/utils/path-utils";
import { each, rw } from "@/utils/probability-utils";
import { round } from "@/utils/string-utils";
import { requireName, requireOneOf } from "@/utils/validation-utils";
import { Features } from "./features-generator";
import { Lakes } from "./lakes";

export const MIN_FLUX_TO_FORM_RIVER = 30;
export const MIN_NAVIGABLE_FLUX = 100;
export const DEFAULT_RIVER_GROUP = "regular";

export interface River {
  i: number; // river id
  source: number; // source cell index
  mouth: number; // mouth cell index
  parent: number; // parent river id
  basin: number; // basin river id
  length: number; // river length
  discharge: number; // river discharge in m3/s
  width: number; // mouth width in km
  widthFactor: number; // width scaling factor
  sourceWidth: number; // source width in km
  name: string; // river name
  meaning?: Meaning; // what the name says, kept apart from the name itself
  type: string; // river type
  group: string; // rendering group, a key of styles.rivers.groups
  cells: number[]; // cells forming the river path
  points?: Point[]; // river points (for meandering)
  label?: Label;
  note?: string;
  tags?: string[];
  lock?: boolean; // its course and data survive regeneration
}

/** a locked river to keep through a regeneration, with the flux along its cells before it */
export interface LockedRiver {
  river: River;
  flux: number[];
}

class RiverModule {
  private FLUX_FACTOR = 500;
  private MAX_FLUX_WIDTH = 1;
  private LENGTH_FACTOR = 200;
  private LENGTH_STEP_WIDTH = 1 / this.LENGTH_FACTOR;
  private LENGTH_PROGRESSION = [1, 1, 2, 3, 5, 8, 13, 21, 34].map(n => n / this.LENGTH_FACTOR);
  readonly CURVE = curveCatmullRom.alpha(0.1);
  private lineGen = line().curve(curveBasis);

  riverTypes = {
    main: {
      big: { River: 1 },
      small: { Creek: 9, River: 3, Brook: 3, Stream: 1 }
    },
    fork: {
      big: { Fork: 1 },
      small: { Branch: 1 }
    }
  };

  regenerate(): void {
    this.generate(true, this.getLocked());
    this.specify();
    Features.defineGroups();
    Features.defineNames();
  }

  /** Start a river at a land point; it flows downhill to the sea, a lake or another river. Returns the river holding it */
  add(x: number, y: number): number {
    const { cells } = pack;
    const cell = Pack.requireCell(x, y);
    if (cells.h[cell] < 20) throw new Error("A river cannot start in the water");
    if (cells.r[cell]) throw new Error(`River ${cells.r[cell]} already flows here`);
    if (cells.b[cell]) throw new Error("A river cannot start at the map edge");
    const lakes = pack.features.filter(feature => feature && feature.type === "lake");
    const heights = lakes.map(lake => lake.height); // resolving depressions raises lakes only to route the flow
    const { error } = this.addDownhill(cell);
    if (error) throw new Error(error);
    lakes.forEach((lake, index) => {
      lake.height = heights[index];
    });
    Lakes.cleanupLakeData();
    return cells.r[cell];
  }

  addDownhill(initialCell: number): { error?: string } {
    const { cells, rivers } = pack;
    let cell = initialCell;
    const riverCells: number[] = [];
    let riverId = this.getNextId(rivers);
    let parent = riverId;

    cells.fl[cell] = grid.cells.prec[cells.g[cell]];
    const heights = this.alterHeights();
    this.resolveDepressions(heights);

    while (cell) {
      cells.r[cell] = riverId;
      riverCells.push(cell);

      const nextCell: number = [...cells.c[cell]].sort((a, b) => heights[a] - heights[b])[0];
      if (heights[cell] <= heights[nextCell]) {
        return { error: `Cell ${cell} is depressed, river cannot flow further` };
      }

      if (heights[nextCell] < 20) {
        riverCells.push(nextCell);
        const feature = pack.features[cells.f[nextCell]];
        if (feature.type === "lake") {
          if (feature.outlet) parent = feature.outlet;
          if (feature.inlets) feature.inlets.push(riverId);
          else feature.inlets = [riverId];
        }
        break;
      }

      if (cells.b[nextCell]) {
        cells.fl[nextCell] += cells.fl[cell];
        riverCells.push(-1);
        break;
      }

      if (!cells.r[nextCell]) {
        cells.fl[nextCell] += cells.fl[cell];
        cell = nextCell;
        continue;
      }

      const oldRiverId = cells.r[nextCell];
      const oldRiver = rivers.find(river => river.i === oldRiverId);
      const oldRiverCells = oldRiver?.cells || cells.i.filter(cellId => cells.r[cellId] === oldRiverId);
      const oldRiverCellsUpper = oldRiverCells.filter(cellId => heights[cellId] > heights[nextCell]);

      if (riverCells.length <= oldRiverCellsUpper.length) {
        cells.conf[nextCell] += cells.fl[cell];
        riverCells.push(nextCell);
        parent = oldRiverId;
        break;
      }

      riverCells.forEach(riverCell => {
        cells.r[riverCell] = oldRiverId;
      });
      oldRiverCells.forEach(oldCell => {
        if (heights[oldCell] > heights[nextCell]) {
          cells.r[oldCell] = 0;
          cells.fl[oldCell] = grid.cells.prec[cells.g[oldCell]];
        } else {
          riverCells.push(oldCell);
          cells.fl[oldCell] += cells.fl[cell];
        }
      });
      riverId = oldRiverId;
      break;
    }

    const river = rivers.find(candidate => candidate.i === riverId);
    const source = riverCells[0];
    const mouth = riverCells[riverCells.length - 2];
    const defaultWidthFactor = this.getDefaultWidthFactor();
    const widthFactor =
      river?.widthFactor || (!parent || parent === riverId ? defaultWidthFactor * 1.2 : defaultWidthFactor);
    const sourceWidth = river?.sourceWidth || this.getSourceWidth(cells.fl[source]);
    const meanderedPoints = this.addMeandering(riverCells);
    const discharge = cells.fl[mouth];
    const length = this.getApproximateLength(meanderedPoints.map(([x, y]) => [x, y]));
    const width = this.getWidth(
      this.getOffset({ flux: discharge, pointIndex: meanderedPoints.length, widthFactor, startingWidth: sourceWidth })
    );

    if (river) {
      // a group the user chose stays
      const isPicked = !river.lock && river.group === this.pickGroup(river.cells ?? []);
      const group = isPicked ? this.pickGroup(riverCells) : river.group;
      // the kept lower course keeps its points, the new upper course runs through cell centers
      const { cells: oldCells, points: oldPoints } = river;
      const kept = oldPoints?.length === oldCells.length && new Map(oldCells.map((cell, k) => [cell, oldPoints[k]]));
      const points = kept
        ? this.getRiverPoints(riverCells).map((point, k) => kept.get(riverCells[k]) ?? point)
        : undefined;
      Object.assign(river, { source, length, discharge, width, cells: riverCells, group, points });
    } else {
      const basin = this.getBasin(parent);
      const type = this.getType({ i: riverId, length, parent } as River);
      const river: River = {
        i: riverId,
        source,
        mouth,
        discharge,
        length,
        width,
        widthFactor,
        sourceWidth,
        parent,
        cells: riverCells,
        basin,
        name: "",
        type,
        group: this.pickGroup(riverCells),
        tags: []
      };
      rivers.push(Object.assign(river, Toponyms.river(river)));
    }
    const tributaries = rivers.filter(candidate => candidate.parent === riverId && candidate.i !== riverId);
    const flowing = rivers.find(candidate => candidate.i === riverId)!;
    this.unifyGroups([...tributaries, flowing]);
    this.coolLava([flowing]);

    return {};
  }

  /** the locked rivers of the current graph, to pass to a regeneration of it */
  getLocked(): LockedRiver[] {
    const { fl } = pack.cells;
    return pack.rivers
      .filter(river => river.lock)
      .map(river => ({ river, flux: river.cells.map(cell => fl[cell] ?? 0) }));
  }

  /** Generate rivers from the heightmap; locked rivers keep their course, the generated ones flow around them */
  generate(allowErosion = true, locked: LockedRiver[] = []) {
    Math.random = Alea(options.map.seed);
    const { cells, features } = pack;

    const riversData: { [riverId: number]: number[] } = {};
    const riverParents: { [key: number]: number } = {};

    const addCellToRiver = (cellId: number, riverId: number) => {
      if (!riversData[riverId]) riversData[riverId] = [cellId];
      else riversData[riverId].push(cellId);
    };

    // rivers carry all the rain; lakes are fed only by the runoff, carried alongside
    const runoff = new Float32Array(cells.i.length);
    let lakeWater = new Float64Array(0); // the flux each lake gets, to pass on what does not evaporate

    const drainWater = () => {
      const cellsNumberModifier = (options.map.graph.points / 10000) ** 0.25;

      const prec = grid.cells.prec;
      const land = cells.i.filter((i: number) => h[i] >= 20).sort((a: number, b: number) => h[b] - h[a]);
      const { outCells: lakeOutCells, water } = Lakes.defineClimateData(h);
      lakeWater = water;

      for (const i of land) {
        cells.fl[i] += prec[cells.g[i]] / cellsNumberModifier; // add flux from precipitation
        runoff[i] += Lakes.getRunoff(i) / cellsNumberModifier;

        // create lake outlet if lake is not in deep depression and its supply exceeds evaporation
        const lakes = lakeOutCells[i]
          ? features.filter(feature => i === feature.outCell && feature.flux > feature.evaporation)
          : [];
        for (const lake of lakes) {
          const lakeCell = cells.c[i].find((c: number) => h[c] < 20 && cells.f[c] === lake.i);
          if (lakeCell === undefined) continue; // a damaged lake: its shore is not on it
          const kept = 1 - lake.evaporation / lake.flux; // the share of the lake water that drains to the outlet
          cells.fl[lakeCell] += lakeWater[lake.i] * kept;
          runoff[lakeCell] += lake.flux - lake.evaporation;

          // allow chain lakes to retain identity
          if (cells.r[lakeCell] !== lake.river) {
            const sameRiver = cells.c[lakeCell].some((c: number) => cells.r[c] === lake.river);

            if (sameRiver) {
              cells.r[lakeCell] = lake.river as number;
              addCellToRiver(lakeCell, lake.river as number);
            } else {
              cells.r[lakeCell] = riverNext;
              addCellToRiver(lakeCell, riverNext);
              riverNext++;
            }
          }

          lake.outlet = cells.r[lakeCell];
          flowDown(i, cells.fl[lakeCell], lake.outlet, runoff[lakeCell]);
        }

        // assign all tributary rivers to outlet basin
        const outlet = lakes[0]?.outlet;
        for (const lake of lakes) {
          if (!Array.isArray(lake.inlets)) continue;
          for (const inlet of lake.inlets) {
            riverParents[inlet] = outlet as number;
          }
        }

        // near-border cell: pour water out of the screen
        if (cells.b[i] && cells.r[i]) {
          addCellToRiver(-1, cells.r[i]);
          continue;
        }

        // downhill cell (make sure it's not in the source lake)
        let min = null;
        if (lakeOutCells[i]) {
          const filtered = cells.c[i].filter((c: number) => !lakes.map(lake => lake.i).includes(cells.f[c]));
          min = filtered.sort((a: number, b: number) => h[a] - h[b])[0];
        } else if (cells.haven[i]) {
          min = cells.haven[i];
        } else {
          min = cells.c[i].reduce((minCell, c) => (h[c] < h[minCell] ? c : minCell));
        }

        // cells is depressed
        if (h[i] <= h[min]) continue;

        // debug
        //   .append("line")
        //   .attr("x1", pack.cells.p[i][0])
        //   .attr("y1", pack.cells.p[i][1])
        //   .attr("x2", pack.cells.p[min][0])
        //   .attr("y2", pack.cells.p[min][1])
        //   .attr("stroke", "#333")
        //   .attr("stroke-width", 0.2);

        if (cells.fl[i] < MIN_FLUX_TO_FORM_RIVER) {
          // flux is too small to operate as a river
          if (h[min] >= 20) {
            cells.fl[min] += cells.fl[i];
            runoff[min] += runoff[i];
          }
          continue;
        }

        // proclaim a new river
        if (!cells.r[i]) {
          cells.r[i] = riverNext;
          addCellToRiver(i, riverNext);
          riverNext++;
        }

        flowDown(min, cells.fl[i], cells.r[i], runoff[i]);
      }

      for (const feature of features) if (feature.type === "lake") feature.flux = rn(feature.flux, 1);
    };

    const flowDown = (toCell: number, fromFlux: number, river: number, fromRunoff: number) => {
      const toFlux = cells.fl[toCell] - cells.conf[toCell];
      const toRiver = cells.r[toCell];

      if (toRiver) {
        // downhill cell already has river assigned
        if (fromFlux > toFlux) {
          cells.conf[toCell] += cells.fl[toCell]; // mark confluence
          if (h[toCell] >= 20) riverParents[toRiver] = river; // min river is a tributary of current river
          cells.r[toCell] = river; // re-assign river if downhill part has less flux
        } else {
          cells.conf[toCell] += fromFlux; // mark confluence
          if (h[toCell] >= 20) riverParents[river] = toRiver; // current river is a tributary of min river
        }
      } else cells.r[toCell] = river; // assign the river to the downhill cell

      if (h[toCell] < 20) {
        // pour water to the water body
        const waterBody = features[cells.f[toCell]];
        if (waterBody.type === "lake") {
          if (!waterBody.river || fromFlux > (waterBody.enteringFlux as number)) {
            waterBody.river = river;
            waterBody.enteringFlux = fromFlux;
          }
          waterBody.flux += fromRunoff;
          lakeWater[waterBody.i] += fromFlux;
          if (!waterBody.inlets) waterBody.inlets = [river];
          else waterBody.inlets.push(river);
        }
      } else {
        // propagate flux and add next river segment
        cells.fl[toCell] += fromFlux;
        runoff[toCell] += fromRunoff;
      }

      addCellToRiver(toCell, river);
    };

    const defineRivers = () => {
      // re-initialize rivers and confluence arrays
      cells.r = new Uint16Array(cells.i.length);
      cells.conf = new Uint16Array(cells.i.length);
      pack.rivers = [];

      const defaultWidthFactor = this.getDefaultWidthFactor();
      const mainStemWidthFactor = defaultWidthFactor * 1.2;

      for (const key in riversData) {
        const riverCells = riversData[key];
        if (riverCells.length < 3) continue; // exclude tiny rivers

        const riverId = +key;
        for (const cell of riverCells) {
          if (cell < 0 || cells.h[cell] < 20) continue;

          // mark real confluences and assign river to cells
          if (cells.r[cell]) cells.conf[cell] = 1;
          else cells.r[cell] = riverId;
        }

        const source = riverCells[0];
        const mouth = riverCells[riverCells.length - 2];
        const parent = riverParents[key] || 0;

        const widthFactor = !parent || parent === riverId ? mainStemWidthFactor : defaultWidthFactor;
        const meanderedPoints = this.addMeandering(riverCells);
        const discharge = cells.fl[mouth]; // m3 in second
        const length = this.getApproximateLength(meanderedPoints.map(([x, y]) => [x, y]));
        const sourceWidth = this.getSourceWidth(cells.fl[source]);
        const width = this.getWidth(
          this.getOffset({
            flux: discharge,
            pointIndex: meanderedPoints.length,
            widthFactor,
            startingWidth: sourceWidth
          })
        );

        pack.rivers.push({
          i: riverId,
          source,
          mouth,
          discharge,
          length,
          width,
          widthFactor,
          sourceWidth,
          parent,
          cells: riverCells,
          group: this.pickGroup(riverCells),
          tags: [] as string[]
        } as River);
      }
    };

    const downcutRivers = () => {
      const MAX_DOWNCUT = 5;

      for (const i of pack.cells.i) {
        if (cells.h[i] < 35) continue; // don't donwcut lowlands
        if (!cells.fl[i]) continue;

        const higherCells = cells.c[i].filter((c: number) => cells.h[c] > cells.h[i]);
        const higherFlux = higherCells.reduce((acc: number, c: number) => acc + cells.fl[c], 0) / higherCells.length;
        if (!higherFlux) continue;

        const downcut = Math.floor(cells.fl[i] / higherFlux);
        if (downcut) cells.h[i] -= Math.min(downcut, MAX_DOWNCUT);
      }
    };

    const calculateConfluenceFlux = () => {
      for (const i of cells.i) {
        if (!cells.conf[i]) continue;

        const sortedInflux = cells.c[i]
          .filter((c: number) => cells.r[c] && h[c] > h[i])
          .map((c: number) => cells.fl[c])
          .sort((a: number, b: number) => b - a);
        cells.conf[i] = sortedInflux.reduce(
          (acc: number, flux: number, index: number) => (index ? acc + flux : acc),
          0
        );
      }
    };

    cells.fl = new Uint16Array(cells.i.length); // water flux array
    cells.r = new Uint16Array(cells.i.length); // rivers array
    cells.conf = new Uint16Array(cells.i.length); // confluences array: holds flux until calculateConfluenceFlux
    for (const feature of features) {
      if (feature.type !== "lake") continue;
      delete feature.inlets; // the rivers of the last generation: their ids go to other rivers now
      delete feature.outlet;
    }
    let riverNext = Math.max(0, ...locked.map(({ river }) => river.i)) + 1; // generated ids follow the locked ones

    const h = this.alterHeights();
    Lakes.detectCloseLakes(h);
    this.resolveDepressions(h);
    drainWater();
    defineRivers();
    if (locked.length) this.mergeLocked(locked);

    calculateConfluenceFlux();
    Lakes.cleanupLakeData();
    if (locked.length) this.linkLockedLakes(locked);
    this.unifyGroups(pack.rivers);
    this.coolLava(pack.rivers);

    if (allowErosion) {
      cells.h = Uint8Array.from(h); // apply gradient
      downcutRivers(); // downcut river beds
    }
  }

  /** a generated river mostly along a locked course is dropped, one reaching it ends there as its tributary */
  private mergeLocked(locked: LockedRiver[]) {
    const { cells } = pack;
    const isLand = (cell: number) => cell >= 0 && cells.h[cell] >= 20;
    // a river's last cell is where it flows into another, not its own course
    const lockedAt = new Map<number, number>(); // land cell -> locked river
    for (const { river } of locked) {
      for (const cell of river.cells.slice(0, -1)) if (isLand(cell) && !lockedAt.has(cell)) lockedAt.set(cell, river.i);
    }

    const generated = pack.rivers.flatMap(river => {
      const land = river.cells.filter(isLand);
      if (land.filter(cell => lockedAt.has(cell)).length * 2 >= land.length) return [];
      const junction = river.cells.findIndex(cell => lockedAt.has(cell));
      if (junction === -1) return [river];
      if (junction < 2) return []; // too short, as generation drops tiny rivers

      const riverCells = river.cells.slice(0, junction + 1);
      const mouth = riverCells.at(-2)!;
      const length = this.getApproximateLength(this.addMeandering(riverCells) as unknown as Point[]);
      const cut = { ...river, cells: riverCells, mouth, discharge: cells.fl[mouth], length };
      return [{ ...cut, parent: lockedAt.get(riverCells.at(-1)!)! }];
    });
    pack.rivers = [...locked.map(({ river }) => river), ...generated];

    // a cell belongs to the river flowing through it, locked first; where one ends on another is a confluence
    cells.r.fill(0);
    cells.conf.fill(0);
    const claim = (cell: number, riverId: number) => {
      if (!isLand(cell)) return;
      if (cells.r[cell] && cells.r[cell] !== riverId) cells.conf[cell] = 1;
      else cells.r[cell] = riverId;
    };
    for (const river of pack.rivers) for (const cell of river.cells.slice(0, -1)) claim(cell, river.i);
    for (const river of pack.rivers) claim(river.cells.at(-1)!, river.i);

    const lockedIds = new Set(locked.map(({ river }) => river.i));
    for (const { river, flux } of locked) {
      // a locked river carries no less than before, and never less downstream than upstream
      let upstream = 0;
      river.cells.forEach((cell, index) => {
        if (!isLand(cell)) return;
        upstream = cells.fl[cell] = Math.max(cells.fl[cell], flux[index] ?? 0, upstream);
      });

      const end = river.cells.at(-1)!;
      const receiver = isLand(end) && cells.r[end] !== river.i ? cells.r[end] : 0;
      if (!lockedIds.has(river.parent)) river.parent = receiver || river.i;
    }
    for (const river of generated) this.updateWidth(river);
  }

  /** a lake a locked river flows out of or into lists it; inlets left without a parent join the lake's outlet */
  private linkLockedLakes(locked: LockedRiver[]) {
    const { cells, features } = pack;
    const lakeAt = (cell: number | undefined) =>
      cell !== undefined && cell >= 0 && features[cells.f[cell]]?.type === "lake" ? features[cells.f[cell]] : undefined;
    for (const { river } of locked) {
      const source = lakeAt(river.cells[0]);
      if (source && !source.outlet) source.outlet = river.i;
      const sink = lakeAt(river.cells.at(-1));
      if (sink && !sink.inlets?.includes(river.i)) sink.inlets = [...(sink.inlets ?? []), river.i];
    }

    const byId = this.byId();
    for (const { type, outlet, inlets } of features) {
      if (type !== "lake" || !outlet || !inlets) continue;
      for (const id of inlets) {
        const isOrphan = this.getParent(id, byId) === id;
        if (id === outlet || !isOrphan || this.chain(outlet, byId).includes(id)) continue; // no loop of parents
        byId.get(id)!.parent = outlet;
      }
    }
  }

  alterHeights(): number[] {
    const { h, c, t } = pack.cells as {
      h: Uint8Array;
      c: number[][];
      t: Uint8Array;
    };
    return Array.from(h).map((h, i) => {
      if (h < 20 || t[i] < 1) return h;
      return h + t[i] / 100 + (mean(c[i].map(c => t[c])) as number) / 10000;
    });
  }

  // depression filling algorithm (for a correct water flux modeling)
  resolveDepressions(h: number[]) {
    const { cells, features } = pack;
    const maxIterations = options.generation.resolveDepressionsSteps;
    const checkLakeMaxIteration = maxIterations * 0.85;
    const elevateLakeMaxIteration = maxIterations * 0.75;

    const neighbors: number[][] = cells.c;
    const height = (i: number) => features[cells.f[i]].height || h[i]; // height of lake or specific cell

    const lakes = features.filter(feature => feature.type === "lake");
    const land = cells.i.filter((i: number) => h[i] >= 20 && !cells.b[i]); // exclude near-border cells
    land.sort((a: number, b: number) => h[a] - h[b]); // lowest cells go first

    // a cell is rechecked only after its own or a neighbor's height changes
    const dirty = new Uint8Array(h.length).fill(1);
    const banks = new Map<number, number[]>(lakes.map(lake => [lake.i, []]));
    for (const i of land) for (const c of neighbors[i]) banks.get(cells.f[c])?.push(i);
    const touchNeighbors = (i: number) => {
      for (const c of neighbors[i]) dirty[c] = 1;
    };
    const touchBanks = (lakeId: number) => {
      for (const i of banks.get(lakeId)!) dirty[i] = 1;
    };

    const progress = [];
    let depressions = Infinity;
    let prevDepressions = null;
    for (let iteration = 0; depressions && iteration < maxIterations; iteration++) {
      if (progress.length > 5 && sum(progress) > 0) {
        // bad progress, abort and set heights back
        this.alterHeights().forEach((height, i) => {
          h[i] = height;
        });
        depressions = land.filter((i: number) => {
          const minHeight = min(neighbors[i], height) as number;
          return minHeight < 100 && h[i] <= minHeight;
        }).length;
        break;
      }

      depressions = 0;

      if (iteration < checkLakeMaxIteration) {
        for (const l of lakes) {
          if (l.closed) continue;
          const minHeight = min(l.shoreline.map((s: number) => h[s])) as number;
          if (minHeight >= 100 || l.height > minHeight) continue;

          if (iteration > elevateLakeMaxIteration) {
            for (const i of l.shoreline) {
              h[i] = cells.h[i];
              dirty[i] = 1;
              touchNeighbors(i);
            }
            l.height = (min(l.shoreline.map((s: number) => h[s])) as number) - 1;
            l.closed = true;
            touchBanks(l.i);
            continue;
          }

          depressions++;
          l.height = (minHeight as number) + 0.2;
          touchBanks(l.i);
        }
      }

      for (const i of land) {
        if (!dirty[i]) continue;
        dirty[i] = 0;

        let minHeight = Infinity;
        for (const c of neighbors[i]) {
          const cellHeight = height(c);
          if (cellHeight < minHeight) minHeight = cellHeight;
        }
        if (minHeight >= 100 || h[i] > minHeight) continue;

        depressions++;
        h[i] = minHeight + 0.1;
        touchNeighbors(i);
      }

      prevDepressions !== null && progress.push(depressions - prevDepressions);
      prevDepressions = depressions;
    }

    depressions && log.warn(`Unresolved depressions: ${depressions}. Edit heightmap to fix`);
  }

  /** meandered course with the index of each cell's anchor among the points */
  getCourse(riverCells: number[], riverPoints: Point[] | null = null) {
    const { h, p } = pack.cells;
    return meander(riverCells, p, {
      anchors: riverPoints ?? undefined,
      meandering: 0.5,
      startStep: h[riverCells[0]] < 20 ? 1 : 10,
      isWaterCell: riverCells.map(c => c !== -1 && h[c] < 20),
      bounds: { width: options.map.graph.width, height: options.map.graph.height },
      endDirection: this.getJoinDirection(riverCells)
    });
  }

  // flow of the river passing through the land cell this one ends in
  getJoinDirection(riverCells: number[]): Point | undefined {
    const end = riverCells.at(-1)!;
    if (end < 0 || pack.cells.h[end] < 20) return;

    const owner = pack.rivers.find(river => river.i === pack.cells.r[end]); // the river holding the cell, mostly
    const flow = owner && this.getFlowAt(owner, end);
    if (flow) return flow;
    for (const river of pack.rivers) {
      const flow = this.getFlowAt(river, end);
      if (flow) return flow;
    }
  }

  private getFlowAt(river: River, cell: number): Point | undefined {
    const index = river.cells?.indexOf(cell) ?? -1; // old maps hold rivers without cells
    if (index === -1 || index === river.cells.length - 1) return;
    const anchors = this.getRiverPoints(river.cells, river.points);
    const [x0, y0] = anchors[Math.max(index - 1, 0)];
    const [x1, y1] = anchors[index + 1];
    return [x1 - x0, y1 - y0];
  }

  addMeandering(riverCells: number[], riverPoints: Point[] | null = null): [number, number, number][] {
    const { fl } = pack.cells;
    const { points, anchorIndices } = this.getCourse(riverCells, riverPoints);

    const flux: number[] = new Array(points.length).fill(0);
    anchorIndices.forEach((pointIndex, anchorIndex) => {
      const cellId = riverCells[anchorIndex];
      const fluxCell = cellId === -1 ? riverCells[anchorIndex - 1] : cellId;
      flux[pointIndex] = fl[fluxCell] || 0;
    });

    return points.map(([x, y], idx) => [x, y, flux[idx]]);
  }

  // anchor positions per river cell (cell centers, or override anchors), with -1 cells resolved to the map edge
  getRiverPoints(riverCells: number[], riverPoints: Point[] | null = null): Point[] {
    if (riverPoints) return riverPoints;

    const { p } = pack.cells;
    return riverCells.map((cell, i) => {
      if (cell === -1)
        return projectToNearestEdge(p[riverCells[i - 1]], options.map.graph.width, options.map.graph.height);
      return p[cell];
    });
  }

  getOffset({
    flux,
    pointIndex,
    widthFactor,
    startingWidth
  }: {
    flux: number;
    pointIndex: number;
    widthFactor: number;
    startingWidth: number;
  }) {
    if (pointIndex === 0) return startingWidth;

    const fluxWidth = Math.min(flux ** 0.7 / this.FLUX_FACTOR, this.MAX_FLUX_WIDTH);
    const lengthWidth =
      pointIndex * this.LENGTH_STEP_WIDTH +
      (this.LENGTH_PROGRESSION[pointIndex] || (this.LENGTH_PROGRESSION.at(-1) as number));
    return widthFactor * (lengthWidth + fluxWidth) + startingWidth;
  }

  /** where the drawn river passes a cell: course point, flow direction and half-width */
  getCrossing(river: River, cell: number): { point: Point; flow: Point; halfWidth: number } | null {
    const anchor = river.cells?.indexOf(cell) ?? -1;
    if (anchor === -1) return null;

    const anchors = river.points?.length === river.cells.length ? river.points : null;
    const { points, anchorIndices } = this.getCourse(river.cells, anchors);
    const pointIndex = anchorIndices[anchor];
    const [x0, y0] = points[Math.max(pointIndex - 1, 0)];
    const [x1, y1] = points[Math.min(pointIndex + 1, points.length - 1)];
    if (x0 === x1 && y0 === y1) return null;

    const { fl } = pack.cells;
    const flux = Math.max(...river.cells.slice(0, anchor + 1).map(c => (c === -1 ? 0 : fl[c] || 0)));
    const { widthFactor, sourceWidth: startingWidth } = river;
    const halfWidth = this.getOffset({ flux, pointIndex, widthFactor, startingWidth });
    return { point: points[pointIndex] as Point, flow: [x1 - x0, y1 - y0], halfWidth };
  }

  getSourceWidth(flux: number) {
    return rn(Math.min(flux ** 0.9 / this.FLUX_FACTOR, this.MAX_FLUX_WIDTH), 2);
  }

  /** half-width at every point of a meandered course */
  getOffsets(points: [number, number, number][], widthFactor: number, startingWidth: number): number[] {
    let flux = 0;
    return points.map(([, , pointFlux], pointIndex) => {
      if (pointFlux > flux) flux = pointFlux;
      return this.getOffset({ flux, pointIndex, widthFactor, startingWidth });
    });
  }

  // build polygon from a list of points and calculated offset (width)
  getRiverPath(points: [number, number, number][], widthFactor: number, startingWidth: number) {
    this.lineGen.curve(this.CURVE);
    const offsets = this.getOffsets(points, widthFactor, startingWidth);
    const riverPointsLeft: [number, number][] = [];
    const riverPointsRight: [number, number][] = [];

    for (let pointIndex = 0; pointIndex < points.length; pointIndex++) {
      const [x0, y0] = points[pointIndex - 1] || points[pointIndex];
      const [x1, y1] = points[pointIndex];
      const [x2, y2] = points[pointIndex + 1] || points[pointIndex];
      const offset = offsets[pointIndex];
      const angle = Math.atan2(y0 - y2, x0 - x2);
      const sinOffset = Math.sin(angle) * offset;
      const cosOffset = Math.cos(angle) * offset;

      riverPointsLeft.push([x1 - sinOffset, y1 + cosOffset]);
      riverPointsRight.push([x1 + sinOffset, y1 - cosOffset]);
    }

    const right = this.lineGen(riverPointsRight.reverse());
    let left = this.lineGen(riverPointsLeft) || "";
    left = left.substring(left.indexOf("C"));

    return round(right + left, 1);
  }

  specify() {
    const rivers = pack.rivers;
    if (!rivers.length) return;

    const smallLength = this.getSmallLength();
    const byId = this.byId();
    for (const river of rivers) {
      river.parent = this.getParent(river.i, byId);
      river.basin = this.getBasin(river.i, byId);
      if (!river.lock) river.type = this.getType(river, smallLength); // a locked river keeps its name and type
    }
    Toponyms.nameRivers(rivers);
  }

  getType({ i, length, parent }: River, smallLength = this.getSmallLength()) {
    const isSmall = length < smallLength;
    const isFork = each(3)(i) && parent && parent !== i;
    return rw(this.riverTypes[isFork ? "fork" : "main"][isSmall ? "small" : "big"]);
  }

  /** rivers shorter than this are the map's small ones */
  /** rivers are thinner on denser graphs */
  private getDefaultWidthFactor(): number {
    return rn(1 / (options.map.graph.points / 10000) ** 0.25, 2);
  }

  private getSmallLength(): number {
    const threshold = Math.min(Math.ceil(pack.rivers.length * 0.15), pack.rivers.length - 1);
    return pack.rivers.map(r => r.length || 0).sort((a, b) => a - b)[threshold];
  }

  /** The stock group the whole land course suits */
  pickGroup(riverCells: number[]): string {
    const { h, g } = pack.cells;
    const { temp, prec } = grid.cells;
    const land = riverCells.filter(cell => cell >= 0 && h[cell] >= 20);
    if (!land.length) return DEFAULT_RIVER_GROUP;

    const temperatures = land.map(cell => temp[g[cell]]);
    if (Math.max(...temperatures) <= 0) return "frozen";
    // the cheap checks first: few rivers rise this high
    const canBeLava = h[riverCells[0]] >= 60 && !this.endsInWater(riverCells);
    if (canBeLava && Math.min(...land.map(cell => h[cell])) >= 45) return "lava";
    const isArid = Math.max(...land.map(cell => prec[g[cell]])) <= 4;
    if (isArid && Math.min(...temperatures) >= 20) return "dry";
    return DEFAULT_RIVER_GROUP;
  }

  /** A river with a tributary of another group falls back to the default, and so on downstream */
  private unifyGroups(tributaries: River[]): void {
    const byId = new Map(pack.rivers.map(river => [river.i, river]));
    const queue = [...tributaries];
    for (let river = queue.pop(); river; river = queue.pop()) {
      const parent = byId.get(river.parent);
      if (!parent || parent === river || parent.lock) continue;
      if (parent.group === DEFAULT_RIVER_GROUP || parent.group === river.group) continue;
      parent.group = DEFAULT_RIVER_GROUP;
      queue.push(parent);
    }
  }

  /** Lava cools where it meets a river of another group: the river turns regular, and so do its lava tributaries */
  private coolLava(rivers: River[]): void {
    const isLava = (river: River) => river.group === "lava" && !river.lock;
    const queue = rivers.filter(isLava);
    if (!queue.length) return; // most maps have no lava

    const byId = new Map(pack.rivers.map(river => [river.i, river]));
    const lava = pack.rivers.filter(isLava);
    for (let river = queue.pop(); river; river = queue.pop()) {
      const parent = byId.get(river.parent);
      if (!isLava(river) || !parent || parent === river || parent.group === "lava") continue;
      river.group = DEFAULT_RIVER_GROUP;
      const cooled = river.i;
      queue.push(...lava.filter(tributary => tributary.parent === cooled && isLava(tributary)));
    }
  }

  /** A course that leaves the map or ends in a lake, unless a lava one */
  private endsInWater(riverCells: number[]): boolean {
    const mouth = riverCells[riverCells.length - 1];
    if (mouth < 0) return true;
    const feature = pack.cells.h[mouth] < 20 && pack.features[pack.cells.f[mouth]];
    return !!feature && feature.type === "lake" && feature.subtype !== "lava";
  }

  getApproximateLength(points: Point[] = []) {
    const length = points.reduce((s, v, i, p) => s + (i ? Math.hypot(v[0] - p[i - 1][0], v[1] - p[i - 1][1]) : 0), 0);
    return rn(length, 2);
  }

  // Real mouth width examples: Amazon 6000m, Volga 6000m, Dniepr 3000m, Mississippi 1300m, Themes 900m,
  // Danube 800m, Daugava 600m, Neva 500m, Nile 450m, Don 400m, Wisla 300m, Pripyat 150m, Bug 140m, Muchavets 40m
  getWidth(offset: number, digits = 2) {
    return rn((offset / 1.5) ** 1.8, digits); // mouth width in km
  }

  /** Rename a river; a custom label keeps its pattern when the old name stands in it as a whole word */
  rename(riverId: number, name: string): void {
    this.living(riverId); // before its culture is read
    this.setName(riverId, { name, meaning: Toponyms.properOf({ type: "river", id: riverId }, name) });
  }

  /** Rename a river and set what the name says: with no meaning it is a proper name, whatever the old one said */
  setName(riverId: number, { name, meaning }: Named): void {
    const river = this.living(riverId);
    const old = river.name;
    river.name = requireName(name);
    river.meaning = meaning;
    if (river.label?.text) river.label.text = replaceWholeWord(river.label.text, old, river.name) ?? river.label.text;
  }

  /** Lock a river so regeneration keeps its course and data, or unlock it */
  setLocked(riverId: number, locked: boolean): void {
    const river = this.living(riverId);
    if (locked) river.lock = true;
    else delete river.lock;
  }

  /** Set a river's type, a free label such as River, Creek or Fork */
  setType(riverId: number, type: string): void {
    this.living(riverId).type = requireName(type);
  }

  /** Move a river to another river group, which sets how it is drawn */
  setGroup(riverId: number, group: string): void {
    this.living(riverId).group = requireOneOf(group, Object.keys(styles.rivers.groups), "The river group");
  }

  /** presets come before any map; custom groups live on the rivers, stock ones in the defaults */
  ensureRiverGroupStyles(): void {
    const { groups } = styles.rivers;
    const template = groups[DEFAULT_RIVER_GROUP];
    if (!template) return;
    for (const river of pack.rivers ?? []) groups[river.group] ??= structuredClone(template);
  }

  /** Make a river a tributary of another, or a mainstem when the parent is itself; the basin follows */
  setParent(riverId: number, parentId: number): void {
    const river = this.living(riverId);
    this.living(parentId);
    if (parentId !== riverId && this.chain(parentId).includes(riverId))
      throw new Error(`River ${parentId} flows into river ${riverId} and cannot be its mainstem`);
    river.parent = parentId;
    const byId = this.byId();
    for (const other of pack.rivers)
      if (other.i === riverId || this.chain(other.i, byId).includes(riverId))
        other.basin = this.getBasin(other.i, byId);
  }

  /** Set a river's width at its source and how fast it widens downstream; its mouth width follows */
  setWidth(riverId: number, sourceWidth: number, widthFactor: number): void {
    const river = this.living(riverId);
    for (const [label, value] of [
      ["source width", sourceWidth],
      ["width factor", widthFactor]
    ] as const)
      if (typeof value !== "number" || !(value >= 0 && Number.isFinite(value)))
        throw new Error(`The ${label} must be a non-negative number`);
    river.sourceWidth = sourceWidth;
    river.widthFactor = widthFactor;
    this.updateWidth(river);
  }

  /** Draw a river through cells from source to mouth, each a neighbor of the one before (`pack.cells.c`); it joins the river at its last cell, if any. Returns its id */
  create(cellIds: number[]): number {
    const { cells, rivers } = pack;
    if (!Array.isArray(cellIds) || cellIds.length < 2) throw new Error("A river needs at least 2 cells");
    if (new Set(cellIds).size !== cellIds.length) throw new Error("A river passes each cell once");
    for (const cell of cellIds)
      if (!Number.isInteger(cell) || cell < 0 || cell >= cells.i.length) throw new Error(`Cell ${cell} does not exist`);
    if (cells.h[cellIds[0]] < 20) throw new Error("A river cannot start in the water");

    const riverId = this.getNextId(rivers);
    const parent = cells.r[cellIds[cellIds.length - 1]] || riverId;
    for (const cell of cellIds) if (!cells.r[cell]) cells.r[cell] = riverId;

    const source = cellIds[0];
    const mouth = parent === riverId ? cellIds[cellIds.length - 1] : cellIds[cellIds.length - 2];
    const widthFactor = 1.2 * this.getDefaultWidthFactor();
    const river = {
      i: riverId,
      source,
      mouth,
      discharge: cells.fl[mouth], // m3 in second
      length: this.getApproximateLength(this.addMeandering(cellIds) as unknown as Point[]),
      width: 0,
      widthFactor,
      sourceWidth: this.getSourceWidth(cells.fl[source]),
      parent,
      cells: cellIds,
      basin: this.getBasin(parent),
      name: "",
      type: "River",
      group: this.pickGroup(cellIds),
      tags: []
    } as River;
    this.updateWidth(river);
    rivers.push(Object.assign(river, Toponyms.river(river)));
    this.unifyGroups([river]);
    this.coolLava([river]);
    return riverId;
  }

  /** Mouth width from the discharge, the source width and the width factor */
  updateWidth(river: River): void {
    const { cells, discharge, widthFactor, sourceWidth } = river;
    river.width = this.getWidth(
      this.getOffset({
        flux: discharge,
        pointIndex: this.addMeandering(cells).length,
        widthFactor,
        startingWidth: sourceWidth
      })
    );
  }

  /** The rivers a river flows into, nearest first */
  private chain(riverId: number, byId = this.byId()): number[] {
    const chain: number[] = [];
    for (let parent = this.getParent(riverId, byId); parent !== riverId && !chain.includes(parent); ) {
      chain.push(parent);
      riverId = parent;
      parent = this.getParent(riverId, byId);
    }
    return chain;
  }

  private living(riverId: number): River {
    const river = pack.rivers.find(r => r.i === riverId);
    if (!river) throw new Error(`River ${riverId} does not exist`);
    return river;
  }

  /** Make the cells follow a river's course: those it left are free, those it took carry its water */
  syncCells(river: River): void {
    const { cells } = pack;
    const course = new Set(river.cells);
    cells.r.forEach((owner, cell) => {
      if (owner !== river.i || course.has(cell)) return;
      cells.r[cell] = 0;
      cells.fl[cell] = grid.cells.prec[cells.g[cell]];
      cells.conf[cell] = 0;
    });

    let upstream = 0;
    for (const cell of river.cells) {
      if (cell < 0 || cells.h[cell] < 20) continue;
      if (!cells.r[cell]) {
        cells.r[cell] = river.i;
        cells.fl[cell] = Math.max(cells.fl[cell], upstream);
      }
      if (cells.r[cell] === river.i) upstream = cells.fl[cell];
    }
  }

  /** Remove a river with all its tributaries; lakes forget them */
  remove(riverId: number) {
    this.living(riverId);
    const cells = pack.cells;
    const riversToRemove = pack.rivers
      .filter(r => r.i === riverId || r.parent === riverId || r.basin === riverId)
      .map(r => r.i);
    cells.r.forEach((r, i) => {
      if (!r || !riversToRemove.includes(r)) return;
      cells.r[i] = 0;
      cells.fl[i] = grid.cells.prec[cells.g[i]];
      cells.conf[i] = 0;
    });
    pack.rivers = pack.rivers.filter(r => !riversToRemove.includes(r.i));
    Lakes.cleanupLakeData(); // lakes drop the removed rivers from their inlets and outlet
  }

  getParent(r: number, byId = this.byId()): number {
    const parent = byId.get(r)?.parent;
    if (!parent || parent === r || !byId.has(parent)) return r;
    return parent;
  }

  getBasin(r: number, byId = this.byId()): number {
    const parent = this.getParent(r, byId);
    return parent === r ? r : this.getBasin(parent, byId);
  }

  private byId(): Map<number, River> {
    return new Map(pack.rivers.map(river => [river.i, river]));
  }

  getNextId(rivers: { i: number }[]) {
    return rivers.length ? Math.max(...rivers.map(r => r.i)) + 1 : 1;
  }

  isNavigable(cellId: number): boolean {
    const { r, fl } = pack.cells;
    return Boolean(r[cellId]) && fl[cellId] >= MIN_NAVIGABLE_FLUX;
  }

  /** The water body a lake's water ends in: itself if it has no outlet */
  resolveLakeDrainFeature(lakeFeatureId: number): number | null {
    const lake = pack.features[lakeFeatureId];
    if (lake?.type !== "lake") return null;
    if (!lake.outlet) return lakeFeatureId;
    return this.followDrain(lake.outlet);
  }

  /** The water body the river at a cell ends in */
  resolveDrainFeature(cellId: number): number | null {
    return this.followDrain(pack.cells.r[cellId]);
  }

  // downstream through the rivers joined and the lakes crossed, to the sea or a lake with no outlet
  private followDrain(riverId: number): number | null {
    const { cells, features } = pack;
    const byId = this.byId();
    const visited = new Set<number>();
    let river = byId.get(riverId);
    while (river && !visited.has(river.i)) {
      visited.add(river.i);
      const lastCell = river.cells[river.cells.length - 1];
      if (lastCell < 0) return null; // flows off the map

      const feature = features[cells.f[lastCell]];
      if (!feature) return null;
      if (feature.type === "ocean") return feature.i;
      if (feature.type === "lake") {
        if (!feature.outlet) return feature.i;
        river = byId.get(feature.outlet);
      } else {
        const joined = cells.r[lastCell]; // a tributary ends on the river it joins
        river = byId.get(joined && joined !== river.i ? joined : river.parent);
      }
    }
    return null;
  }
}

export const Rivers = new RiverModule();
