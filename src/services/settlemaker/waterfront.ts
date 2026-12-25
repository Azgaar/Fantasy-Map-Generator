import { polygonContains } from "d3";
import type { Burg } from "@/model/political/burgs-generator";
import type { RiverSurvey, WaterSurvey } from "./water-context-types";

interface Waterfront {
  riverId?: string;
  shoreKind?: "ocean" | "lake";
  shoreFeatureId?: string;
}

export function burgWaterfront(burg: Burg, survey?: WaterSurvey): Waterfront | undefined {
  const { cells, features } = pack;
  const ownRiver = cells.r[burg.cell];
  const riverId = (survey && parentAtCentre(burg.cell, survey)) ?? (ownRiver ? String(ownRiver) : undefined);
  const river = riverId ? { riverId } : undefined;
  if (!cells.harbor[burg.cell]) return river;

  const shoreFeatureId = cells.f[cells.haven[burg.cell]];
  const shoreKind = features[shoreFeatureId]?.type;
  if (shoreKind !== "ocean" && shoreKind !== "lake") return river;

  // A non-port needs shore alignment only if the measured shore actually covers its marker.
  if (!burg.port) {
    if (!survey || !("coastlineGeometry" in survey)) return river;
    const body = survey.waterContext.bodies.find(b => b.kind === shoreKind && b.featureId === String(shoreFeatureId));
    const covered = body?.polygonIndices?.some(index =>
      polygonContains(
        survey.coastlineGeometry[index].map(({ x, y }) => [x, y]),
        [0, 0]
      )
    );
    if (!covered) return river;
  }
  return { ...river, shoreKind, shoreFeatureId: String(shoreFeatureId) };
}

function coversCentre({ centreline, widthsM }: RiverSurvey): boolean {
  for (let i = 1; i < centreline.length; i++) {
    const a = centreline[i - 1],
      b = centreline[i];
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const length2 = dx * dx + dy * dy;
    if (!length2) continue;
    const t = Math.max(0, Math.min(1, -(a.x * dx + a.y * dy) / length2));
    const width = widthsM[i - 1] + (widthsM[i] - widthsM[i - 1]) * t;
    if (Math.hypot(a.x + dx * t, a.y + dy * t) < width / 2) return true;
  }
  return false;
}

// A confluence cell may be labelled with the tributary that ends there.
function parentAtCentre(cell: number, survey: WaterSurvey): string | undefined {
  const own = pack.cells.r[cell];
  if (!own || !("rivers" in survey) || !survey.rivers) return;
  const tributary = pack.rivers.find(river => river.i === own);
  if (!tributary?.parent || tributary.parent === own || tributary.cells.at(-1) !== cell) return;
  const parent = pack.rivers.find(river => river.i === tributary.parent);
  if (!parent) return;
  const junction = parent.cells.indexOf(cell);
  if (junction <= 0 || junction === parent.cells.length - 1) return;
  const id = String(parent.i);
  if (survey.rivers.some(river => river.id === id && coversCentre(river))) return id;
}
