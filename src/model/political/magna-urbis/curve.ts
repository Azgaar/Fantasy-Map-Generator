type Vec2 = { x: number; y: number };

/** Sample a cubic through the FMG points, with shared tangents at each bend. The handles are bounded
 * by the neighbouring spans and by the allowed deviation so a curve does not move a junction or loop. */
export function sampleFmgCurve(path: Vec2[], deviation: number, maxPoints: number): Vec2[] {
  if (path.length < 3) return path;
  const steps = Math.min(6, Math.floor((maxPoints - 1) / (path.length - 1)));
  if (steps < 2) return path;
  const spans = path.slice(1).map((b, i) => Math.hypot(b.x - path[i].x, b.y - path[i].y));
  const tangents = path.map((p, i) => {
    const previous = path[i - 1],
      next = path[i + 1];
    if (!previous || !next || !spans[i - 1] || !spans[i]) return { x: 0, y: 0 };
    const x = (p.x - previous.x) / spans[i - 1] + (next.x - p.x) / spans[i];
    const y = (p.y - previous.y) / spans[i - 1] + (next.y - p.y) / spans[i];
    const scale = Math.min(spans[i - 1] / 3, spans[i] / 3, deviation) / (Math.hypot(x, y) || 1);
    return { x: x * scale, y: y * scale };
  });
  const points = [path[0]];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i],
      u = tangents[i - 1],
      v = tangents[i];
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const bow = Math.max(Math.abs(dx * u.y - dy * u.x), Math.abs(dx * v.y - dy * v.x));
    if (bow > 1e-5 * deviation * spans[i - 1]) {
      for (let j = 1; j < steps; j++) {
        const t = (1 - Math.cos((Math.PI * j) / steps)) / 2,
          s = 1 - t;
        const f = t * t * (3 - 2 * t);
        points.push({
          x: a.x + dx * f + 3 * s * t * (s * u.x - t * v.x),
          y: a.y + dy * f + 3 * s * t * (s * u.y - t * v.y)
        });
      }
    }
    points.push(b);
  }
  return points;
}
