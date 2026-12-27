import { Mesh, MeshBasicMaterial, PlaneGeometry, Raycaster, Vector3 } from "three";
import { LoopSubdivision } from "three-subdivide";
import { expect, test } from "vitest";
import { getSurface } from "./surface-height";

test("heights follow the smoothed mesh, whose triangles are cut irregularly", () => {
  const [width, height, cols, rows] = [300, 200, 31, 21];
  const plane = new PlaneGeometry(width, height, cols - 1, rows - 1);
  const vertices = plane.getAttribute("position");
  for (let i = 0; i < vertices.count; i++) {
    vertices.setZ(i, 20 + 10 * Math.sin(vertices.getX(i) / 20) + 10 * Math.cos(vertices.getY(i) / 20));
  }
  const smooth = LoopSubdivision.modify(plane, 1, { split: true, preserveEdges: true });
  const surface = getSurface(smooth, width, height, (cols - 1) * 4 + 1, (rows - 1) * 4 + 1);

  const mesh = new Mesh(smooth, new MeshBasicMaterial());
  for (let i = 1; i < 60; i++) {
    const [x, y] = [(i * 37.3) % width, (i * 23.7) % height];
    const ray = new Raycaster(new Vector3(x - width / 2, height / 2 - y, 100), new Vector3(0, 0, -1));
    expect(Math.abs(surface.heightAt(x, y) - ray.intersectObject(mesh)[0].point.z)).toBeLessThan(0.3);
  }
});
