// What the WebGL drawings of the map share: a painter with its context, a frame, and a mesh for each draw call
import { fitCanvas, type View } from "@/renderers/viewport/viewport";
import { t } from "@/utils/i18n";
import { log } from "@/utils/logger";
import { notify } from "@/utils/notices";

const NOTICE_KEY = "fmg-webgl-notice"; // set once the user is told that WebGL2 is missing

/** What a vertex shader starts with: `project` puts a map point where the camera sees it */
export const CAMERA = /* glsl */ `#version 300 es
  uniform vec3 camera; // scale, x, y
  uniform vec2 view; // the map window, px
  vec4 project(vec2 point) {
    vec2 place = (point * camera.x + camera.yz) / view * 2.0 - 1.0;
    return vec4(place.x, -place.y, 0, 1);
  }`;

type Uniforms = Record<string, readonly number[]>;
export type CameraUniforms = ReturnType<typeof getCameraUniforms>;

export const getCameraUniforms = ({ scale, x, y, width, height }: View) => ({
  camera: [scale, x, y],
  view: [width, height]
});

/** Draws on a canvas over the map. What it makes in the WebGL context, its stage, is lost with it and made again */
export abstract class WebGlPainter<Stage extends object> {
  protected stage: (Stage & { gl: WebGL2RenderingContext }) | null = null; // null without WebGL2

  /** `redraw` is called for a new stage, which has nothing to show */
  constructor(
    protected readonly canvas: HTMLCanvasElement,
    redraw: () => void,
    private readonly options?: { stencil: boolean }
  ) {
    canvas.addEventListener("webglcontextlost", event => {
      event.preventDefault(); // or it is never restored
      this.stage = null;
    });
    canvas.addEventListener("webglcontextrestored", () => {
      this.open();
      redraw();
    });
    this.open();
  }

  /** One frame at the current camera */
  abstract paint(): void;

  /** Make what is drawn with. It runs before the fields of the class are set */
  protected abstract createStage(gl: WebGL2RenderingContext): Stage;

  private open(): void {
    const gl = this.canvas.getContext("webgl2", { depth: false, antialias: false, ...this.options });
    if (!gl) return void reportNoWebGl();
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); // the colors are premultiplied
    this.stage = { gl, ...this.createStage(gl) };
  }
}

function reportNoWebGl(): void {
  log.error("Map icons and labels need WebGL2, which this browser does not provide");
  if (localStorage.getItem(NOTICE_KEY)) return;
  localStorage.setItem(NOTICE_KEY, "true");
  notify(t("Turn on graphics acceleration in your browser to see labels and icons"), "error"); // stays until clicked
}

/** Start a frame: a blank canvas as large as the view, `ratio` px to a css one */
export function openFrame(gl: WebGL2RenderingContext, view: View, ratio?: number): void {
  const canvas = gl.canvas as HTMLCanvasElement;
  fitCanvas(canvas, view, ratio);
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
}

interface MeshLayout {
  attributes: Record<string, number>; // the numbers each takes of an item, in buffer order
  isInstanced: boolean; // an item is a square of its own, not a corner of a triangle
}

/** One draw call: a program and the buffer it reads */
export class Mesh {
  private count = 0; // items in the buffer
  private readonly program: WebGLProgram;
  private readonly buffer: WebGLBuffer;
  private readonly array: WebGLVertexArrayObject;
  private readonly itemSize: number;
  private readonly locations: number[]; // of the attributes
  private readonly uniforms = new Map<string, WebGLUniformLocation | null>();

  constructor(
    private readonly gl: WebGL2RenderingContext,
    [vertex, fragment]: readonly [string, string],
    private readonly layout: MeshLayout
  ) {
    this.program = gl.createProgram();
    this.compile(gl.VERTEX_SHADER, vertex);
    this.compile(gl.FRAGMENT_SHADER, fragment);
    gl.linkProgram(this.program);
    if (!gl.getProgramParameter(this.program, gl.LINK_STATUS) && !gl.isContextLost())
      throw new Error(`Shader: ${gl.getProgramInfoLog(this.program)}`);

    this.itemSize = Object.values(layout.attributes).reduce((sum, size) => sum + size, 0);
    this.buffer = gl.createBuffer();
    this.array = gl.createVertexArray();
    gl.bindVertexArray(this.array);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    this.locations = Object.keys(layout.attributes).map(name => gl.getAttribLocation(this.program, name));
    for (const location of this.locations) {
      gl.enableVertexAttribArray(location);
      if (layout.isInstanced) gl.vertexAttribDivisor(location, 1);
    }
    this.readFrom(0);
  }

  get isEmpty(): boolean {
    return !this.count;
  }

  fill(data: Float32Array): void {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    this.count = data.length / this.itemSize;
  }

  /** Draw `count` of the items, starting with the `first` */
  draw(uniforms: Uniforms, first = 0, count = this.count - first): void {
    const { gl } = this;
    gl.useProgram(this.program);
    gl.bindVertexArray(this.array);
    for (const [name, value] of Object.entries(uniforms)) {
      const location = this.locate(name);
      if (value.length === 1) gl.uniform1fv(location, value);
      else if (value.length === 2) gl.uniform2fv(location, value);
      else gl.uniform3fv(location, value);
    }
    if (this.layout.isInstanced) {
      this.readFrom(first);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    } else gl.drawArrays(gl.TRIANGLES, first, count);
  }

  /** Point the attributes at an item: WebGL2 always draws from instance 0 */
  private readFrom(item: number): void {
    const { gl, itemSize } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    let offset = item * itemSize;
    Object.values(this.layout.attributes).forEach((size, i) => {
      gl.vertexAttribPointer(this.locations[i], size, gl.FLOAT, false, itemSize * 4, offset * 4);
      offset += size;
    });
  }

  private compile(type: number, source: string): void {
    const shader = this.gl.createShader(type)!;
    this.gl.shaderSource(shader, source);
    this.gl.compileShader(shader);
    this.gl.attachShader(this.program, shader);
  }

  private locate(name: string): WebGLUniformLocation | null {
    if (!this.uniforms.has(name)) this.uniforms.set(name, this.gl.getUniformLocation(this.program, name));
    return this.uniforms.get(name)!;
  }
}
