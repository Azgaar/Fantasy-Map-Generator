// One WebGL draw call: a program and the buffer it reads

interface MeshLayout {
  attributes: Record<string, number>; // the numbers each takes of an item, in buffer order
  isInstanced: boolean; // an item is a square of its own, not a corner of a triangle
}

export class Mesh {
  private count = 0; // items in the buffer
  private readonly program: WebGLProgram;
  private readonly buffer: WebGLBuffer;
  private readonly array: WebGLVertexArrayObject;
  private readonly itemSize: number;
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
    let offset = 0;
    for (const [name, size] of Object.entries(layout.attributes)) {
      const location = gl.getAttribLocation(this.program, name);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, this.itemSize * 4, offset * 4);
      if (layout.isInstanced) gl.vertexAttribDivisor(location, 1);
      offset += size;
    }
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

  draw(uniforms: Record<string, readonly number[]>): void {
    const { gl } = this;
    gl.useProgram(this.program);
    gl.bindVertexArray(this.array);
    for (const [name, value] of Object.entries(uniforms)) {
      const location = this.locate(name);
      if (value.length === 1) gl.uniform1fv(location, value);
      else if (value.length === 2) gl.uniform2fv(location, value);
      else gl.uniform3fv(location, value);
    }
    if (this.layout.isInstanced) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);
    else gl.drawArrays(gl.TRIANGLES, 0, this.count);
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
