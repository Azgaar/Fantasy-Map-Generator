import { viewport } from "@/renderers/viewport/viewport";

export interface PrimitiveBatch {
  geometry: Float32Array; // x, y, radius or top, animation delay in milliseconds
  fill: number[];
  stroke: number[];
  width: number;
}

/** Analytic circles and butt-capped bars: no SVG rasterization or texture atlas. */
export class NativePrimitives {
  readonly canvas = document.createElement("canvas");
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly buffer: WebGLBuffer;
  private readonly vao: WebGLVertexArrayObject;
  private batches: PrimitiveBatch[] = [];
  private locations = new Map<string, WebGLUniformLocation | null>();
  private uploads = 0;
  private frames = 0;

  constructor(circles: boolean) {
    const gl = this.canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl) throw new Error("WebGL2 unavailable");
    this.gl = gl;
    const program = gl.createProgram()!;
    this.program = program;
    try {
      this.attach(
        gl.VERTEX_SHADER,
        `#version 300 es
        precision highp float;
        layout(location=0) in vec4 shape;
        uniform vec3 camera;
        uniform vec2 screen;
        uniform float elapsed, width;
        out vec2 point;
        flat out vec2 extent;
        flat out float radius;
        void main() {
          vec2 corners[6] = vec2[6](vec2(-1,-1),vec2(1,-1),vec2(-1,1),vec2(-1,1),vec2(1,-1),vec2(1,1));
          float t = clamp((elapsed - shape.w) / ${circles ? "800.0" : "2000.0"}, 0.0, 1.0);
          float growth = 1.0 - cos(t * 1.5707963267948966);
          vec2 center = shape.xy;
          ${
            circles
              ? `
            radius = shape.z * growth * camera.z;
            extent = vec2(radius + width * camera.z * .5);
          `
              : `
            float end = mix(shape.y, shape.z, growth);
            center.y = (shape.y + end) * .5;
            radius = abs(shape.y - end) * camera.z;
            extent = vec2(width * camera.z * .5, radius * .5);
          `
          }
          point = corners[gl_VertexID] * (extent + vec2(1.0));
          vec2 pixel = center * camera.z + camera.xy + point;
          vec2 clip = pixel / screen * 2.0 - 1.0;
          gl_Position = vec4(clip.x, -clip.y, 0, 1);
        }`
      );
      this.attach(
        gl.FRAGMENT_SHADER,
        `#version 300 es
        precision highp float;
        uniform vec4 fill, stroke;
        uniform float width;
        uniform vec3 camera;
        in vec2 point;
        flat in vec2 extent;
        flat in float radius;
        out vec4 color;
        float coverage(float distance) {
          float aa = max(fwidth(distance), .0001);
          return clamp(.5 - distance / aa, 0.0, 1.0);
        }
        vec4 premultiply(vec4 c, float coverage) { return vec4(c.rgb * c.a, c.a) * coverage; }
        void main() {
          if (radius <= 0.0) discard;
          ${
            circles
              ? `
            float d = length(point);
            vec4 base = premultiply(fill, coverage(d - radius));
            float halfStroke = width * camera.z * .5;
            float inner = radius - halfStroke;
            float ring = coverage(d - radius - halfStroke) - (inner > 0.0 ? coverage(d - inner) : 0.0);
            vec4 edge = premultiply(stroke, max(0.0, ring));
            color = edge + base * (1.0 - edge.a);
          `
              : `
            if (width <= 0.0) discard;
            vec2 d = abs(point) - extent;
            float distance = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
            color = premultiply(stroke, coverage(distance));
          `
          }
        }`
      );
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program)!);
    } catch (error) {
      gl.deleteProgram(program);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      throw error;
    }
    this.buffer = gl.createBuffer()!;
    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribDivisor(0, 1);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.canvas.style.cssText = "display:block;pointer-events:none";
  }

  update(batches: PrimitiveBatch[]): void {
    this.batches = batches;
    const count = batches.reduce((sum, batch) => sum + batch.geometry.length, 0);
    const data = new Float32Array(count);
    let offset = 0;
    for (const batch of batches) {
      data.set(batch.geometry, offset);
      offset += batch.geometry.length;
    }
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    this.uploads++;
  }

  draw(elapsed: number): void {
    const { width, height, scale, x, y } = viewport;
    const gl = this.gl;
    const w = Math.max(1, Math.round(width * devicePixelRatio));
    const h = Math.max(1, Math.round(height * devicePixelRatio));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.canvas.style.width = `${width}px`;
      this.canvas.style.height = `${height}px`;
    }
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.uniform3f(this.uniform("camera"), x, y, scale);
    gl.uniform2f(this.uniform("screen"), width, height);
    gl.uniform1f(this.uniform("elapsed"), elapsed);
    let offset = 0;
    for (const batch of this.batches) {
      gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, offset);
      gl.uniform4fv(this.uniform("fill"), batch.fill);
      gl.uniform4fv(this.uniform("stroke"), batch.stroke);
      gl.uniform1f(this.uniform("width"), batch.width);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, batch.geometry.length / 4);
      offset += batch.geometry.byteLength;
    }
    this.frames++;
  }

  info() {
    const gl = this.gl;
    const extension = gl.getExtension("WEBGL_debug_renderer_info");
    const bytes = this.batches.reduce((sum, batch) => sum + batch.geometry.byteLength, 0);
    return {
      instances: bytes / 16,
      instanceBytes: bytes,
      colorBufferBytes: this.canvas.width * this.canvas.height * 4,
      uploads: this.uploads,
      frames: this.frames,
      renderer: extension
        ? (gl.getParameter(extension.UNMASKED_RENDERER_WEBGL) as string)
        : (gl.getParameter(gl.RENDERER) as string)
    };
  }

  destroy(): void {
    this.gl.deleteBuffer(this.buffer);
    this.gl.deleteVertexArray(this.vao);
    this.gl.deleteProgram(this.program);
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
    this.batches = [];
    this.canvas.remove();
  }

  private uniform(name: string) {
    if (!this.locations.has(name)) this.locations.set(name, this.gl.getUniformLocation(this.program, name));
    return this.locations.get(name)!;
  }

  private attach(type: number, source: string) {
    const gl = this.gl;
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const message = gl.getShaderInfoLog(shader)!;
      gl.deleteShader(shader);
      throw new Error(message);
    }
    gl.attachShader(this.program, shader);
    gl.deleteShader(shader);
  }
}
