// Lines laid on the terrain as ribbons of real geometry: sharp at any distance, unlike a texture
import * as THREE from "three";
import type { Point } from "@/types/global";
import type { Surface } from "./surface-height";

export interface DrapedLine {
  points: Point[]; // map coordinates
  halfWidths: number[]; // one per point, or a single one for the whole line
}

export interface LineStyle {
  color: string;
  opacity: number;
  dashes?: string | number | null; // as in svg stroke-dasharray
  cap?: string | null; // as in svg stroke-linecap
}

const MAX_DASHES = 8;
const CAPS = ["butt", "square", "round"];

export function createDrapedLines(lines: DrapedLine[], style: LineStyle, surface: Surface, size: Point): THREE.Mesh {
  const mesh = new THREE.Mesh(buildGeometry(lines, surface, size), new THREE.MeshLambertMaterial());
  const { material } = mesh;
  material.color.set(style.color);
  material.opacity = style.opacity;
  material.transparent = true;
  material.depthWrite = false;

  const uniforms = {
    uPixel: { value: 0 },
    uEdge: { value: new THREE.Vector2(size[0] / 2, size[1] / 2) },
    uCap: { value: Math.max(CAPS.indexOf(style.cap ?? ""), 0) }
  };
  drawAsLine(material, { ...uniforms, ...getDashUniforms(style.dashes) });
  mesh.onBeforeRender = (renderer, _scene, camera) => {
    const target = renderer.getRenderTarget() ?? renderer.domElement;
    uniforms.uPixel.value = 2 / (camera.projectionMatrix.elements[5] * target.height);
  };

  mesh.receiveShadow = true;
  return mesh;
}

/** start and end of every dash within the period */
export function parseDashes(value: string | number | null | undefined): { dashes: Point[]; period: number } {
  let lengths = String(value ?? "")
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number);
  if (lengths.some(length => !(length >= 0))) lengths = [];
  if (lengths.length % 2) lengths = [...lengths, ...lengths];

  const dashes: Point[] = [];
  let period = 0;
  for (let i = 0; i < lengths.length; i += 2) {
    dashes.push([period, period + lengths[i]]);
    period += lengths[i] + lengths[i + 1];
  }
  const isSolid = !period || dashes.length > MAX_DASHES || lengths.every((length, i) => i % 2 === 0 || !length);
  return isSolid ? { dashes: [], period: 0 } : { dashes, period };
}

function getDashUniforms(value: LineStyle["dashes"]) {
  const { dashes, period } = parseDashes(value);
  const slots = Array.from({ length: MAX_DASHES }, (_, i) => new THREE.Vector2(...(dashes[i] ?? [0, 0])));
  return { uDashes: { value: slots }, uDashCount: { value: dashes.length }, uPeriod: { value: period } };
}

/** Cut a line where it crosses the edges of the terrain triangles, so that it bends with them */
export function splitByTriangles({ points, halfWidths }: DrapedLine, { stepX, stepY }: Surface): DrapedLine {
  const split: DrapedLine = { points: [], halfWidths: [] };
  const widthAt = (i: number) => halfWidths[Math.min(i, halfWidths.length - 1)];

  for (let i = 0; i < points.length - 1; i++) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[i + 1];
    if (x0 === x1 && y0 === y1) continue;

    const cuts = [0];
    const [u0, v0, u1, v1] = [x0 / stepX, y0 / stepY, x1 / stepX, y1 / stepY];
    // columns, rows and the diagonals of the squares
    for (const [from, to] of [
      [u0, u1],
      [v0, v1],
      [u0 + v0, u1 + v1]
    ]) {
      // biome-ignore format: one line
      for (let edge = Math.ceil(Math.min(from, to)); edge < Math.max(from, to); edge++) {
        cuts.push((edge - from) / (to - from));
      }
    }
    cuts.sort((a, b) => a - b);

    let previous = -1;
    for (const t of cuts) {
      if (t - previous < 1e-3 || t > 0.999) continue;
      previous = t;
      split.points.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]);
      split.halfWidths.push(widthAt(i) + (widthAt(i + 1) - widthAt(i)) * t);
    }
  }

  split.points.push(points.at(-1)!);
  split.halfWidths.push(widthAt(points.length - 1));
  return split;
}

// a vertex holds the point of the course and the way to its bank: the shader widens lines thinner than a pixel
function buildGeometry(lines: DrapedLine[], surface: Surface, [width, height]: Point): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const sides: number[] = [];
  const courses: number[] = []; // distance along the line, -1 or 1 for the bank, half width
  const indices: number[] = [];

  for (const line of lines) {
    const { points, halfWidths } = splitByTriangles(line, surface);
    if (points.length < 2) continue;
    let distance = 0;

    for (let i = 0; i < points.length; i++) {
      const [x, y] = points[i];
      const [px, py] = points[i - 1] ?? points[i];
      const [nx, ny] = points[i + 1] ?? points[i];
      const [inX, inY] = toUnit(x - px, y - py);
      const [outX, outY] = toUnit(nx - x, ny - y);
      const [dx, dy] = toUnit(inX + outX, inY + outY);
      distance += Math.hypot(x - px, y - py);

      const halfWidth = halfWidths[i];
      const cos = i && i < points.length - 1 ? dx * outX + dy * outY : 1;
      const reach = halfWidth / Math.max(cos, 0.5); // keeps the width in a turn
      const z = surface.heightAt(x, y);
      const normal = getNormal(surface, x, y);

      for (const bank of [1, -1]) {
        const [sideX, sideY] = [dy * reach * bank, -dx * reach * bank];
        positions.push(x - width / 2, height / 2 - y, z);
        normals.push(...normal);
        sides.push(sideX, -sideY, surface.heightAt(x + sideX, y + sideY) - z);
        courses.push(distance, bank, halfWidth);
      }

      if (!i) continue;
      const left = positions.length / 3 - 2;
      indices.push(left - 2, left - 1, left, left, left - 1, left + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("side", new THREE.Float32BufferAttribute(sides, 3));
  geometry.setAttribute("course", new THREE.Float32BufferAttribute(courses, 3));
  geometry.setIndex(indices);
  return geometry;
}

function toUnit(x: number, y: number): Point {
  const length = Math.hypot(x, y) || 1;
  return [x / length, y / length];
}

function getNormal({ stepX, stepY, heightAt }: Surface, x: number, y: number): [number, number, number] {
  const slopeX = (heightAt(x + stepX / 2, y) - heightAt(x - stepX / 2, y)) / stepX;
  const slopeY = (heightAt(x, y + stepY / 2) - heightAt(x, y - stepY / 2)) / stepY;
  const length = Math.hypot(slopeX, slopeY, 1);
  return [-slopeX / length, slopeY / length, 1 / length];
}

function drawAsLine(material: THREE.Material, uniforms: Record<string, THREE.IUniform>): void {
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = `
      attribute vec3 side;
      attribute vec3 course;
      uniform float uPixel;
      varying vec3 vCourse;
      varying vec2 vPlace;
      varying float vFade;
      ${shader.vertexShader}`
      .replace(
        "#include <begin_vertex>",
        `float pixel = -(modelViewMatrix * vec4(position, 1.0)).z * uPixel;
        float widening = max(1.0, 0.5 * pixel / max(course.z, 1e-4)); // a pixel wide at least, and fainter instead
        vCourse = course;
        vFade = 1.0 / widening;
        vec3 transformed = position + side * widening;
        vPlace = transformed.xy;`
      )
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        // the depth of a point slightly closer to the camera, so that the terrain does not cut into the line
        float viewDistance = max(-mvPosition.z, 1.0);
        vec4 closer = projectionMatrix * vec4(mvPosition.xyz * (1.0 - min((0.3 + 0.003 * viewDistance) / viewDistance, 0.5)), 1.0);
        gl_Position.z = closer.z / closer.w * gl_Position.w;`
      );

    shader.fragmentShader = `
      uniform vec2 uDashes[${MAX_DASHES}];
      uniform int uDashCount;
      uniform float uPeriod;
      uniform int uCap;
      uniform vec2 uEdge;
      varying vec3 vCourse;
      varying vec2 vPlace;
      varying float vFade;

      float getDashCover() {
        float halfWidth = vCourse.z;
        float cap = uCap == 0 ? 0.0 : halfWidth;
        float at = mod(vCourse.x, uPeriod);
        float gap = 1e6; // distance to the closest dash, negative inside
        float drawn = 0.0;
        for (int i = 0; i < uDashCount; i++) {
          vec2 dash = uDashes[i];
          drawn += dash.y - dash.x + 2.0 * cap;
          for (int turn = -1; turn <= 1; turn++) {
            float x = at + float(turn) * uPeriod;
            gap = min(gap, max(dash.x - x, x - dash.y));
          }
        }
        if (uCap == 2) gap = length(vec2(max(gap, 0.0), vCourse.y * halfWidth));

        float blur = max(fwidth(vCourse.x), 1e-4);
        float cover = 1.0 - smoothstep(-0.5, 0.5, (gap - cap) / blur);
        return mix(cover, min(drawn / uPeriod, 1.0), smoothstep(0.25, 0.75, blur / uPeriod)); // even tone from afar
      }
      ${shader.fragmentShader}`.replace(
      "#include <color_fragment>",
      `#include <color_fragment>
      if (any(greaterThan(abs(vPlace), uEdge))) discard; // borders run past the map
      diffuseColor.a *= vFade * (uDashCount > 0 ? getDashCover() : 1.0);`
    );
  };
}
