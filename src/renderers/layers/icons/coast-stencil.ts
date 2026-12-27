// The coast in the stencil buffer: what is drawn after it shows on one side only
import { CAMERA, type CameraUniforms, Mesh } from "@/renderers/canvas/webgl";
import { findEl } from "@/utils/node-utils";
import { fanOut } from "./outline-fan";

export type CoastSide = "land" | "water";

const SHADERS = [
  /* glsl */ `${CAMERA}
  in vec2 point;
  void main() { gl_Position = project(point); }`,
  /* glsl */ `#version 300 es
  precision lowp float;
  out vec4 color;
  void main() { color = vec4(0); }`
] as const;

export class CoastStencil {
  private readonly mesh: Mesh;
  private outlines = ""; // the paths the mesh is made of

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.mesh = new Mesh(gl, SHADERS, { attributes: { point: 2 }, isInstanced: false });
  }

  /** Follow the shared outlines */
  update(): void {
    const outlines = Array.from(findEl("featurePaths")?.children ?? [], path => path.getAttribute("d") ?? "");
    const key = outlines.join("");
    if (key === this.outlines) return;
    this.outlines = key;
    this.mesh.fill(fanOut(outlines));
  }

  /** Keep what is drawn from now on to a side of the coast */
  start(side: CoastSide, camera: CameraUniforms): void {
    const { gl } = this;
    gl.enable(gl.STENCIL_TEST);
    gl.colorMask(false, false, false, false);
    gl.stencilFunc(gl.ALWAYS, 0, 1);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.INVERT); // a point is on land when an odd number of triangles cover it
    this.mesh.draw(camera);
    gl.colorMask(true, true, true, true);
    gl.stencilFunc(gl.EQUAL, side === "land" ? 1 : 0, 1);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
  }

  stop(): void {
    this.gl.disable(this.gl.STENCIL_TEST);
  }
}
