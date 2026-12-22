// Relief on the GPU: every icon is an instance of one square, its art a layer of a texture array, the clip a stencil
import { Icons } from "@/model/icons";
import { fanOut } from "@/renderers/outline-fan";
import { viewport } from "@/renderers/viewport/viewport";
import { getBase64 } from "@/utils/file-utils";
import { log } from "@/utils/logger";
import { findEl } from "@/utils/node-utils";

/** An icon as drawn: a square on the map holding the art of a symbol */
export interface ReliefQuad {
  symbol: string;
  x: number;
  y: number;
  size: number;
}

/** What the icons are drawn with: css the art inherits, and the part of the map they are shown on */
interface ReliefLook {
  ink: string;
  clip: "land" | "water" | null;
}

interface Art {
  symbol: Element | null; // the definition it was drawn from: an edited custom icon gets a new one
  ink: string;
  layer: number;
  drawn: Promise<void> | null; // null once it is in the texture
}

/** The art of the symbols in use: a texture array has a fixed number of layers, so it is made anew to hold more */
interface Album {
  texture: WebGLTexture;
  capacity: number;
  arts: Map<string, Art>;
  isScaled: boolean; // the smaller sizes of every art are up to date
}

type View = typeof viewport;

const ART_SIZE = 512; // px, a side of a texture: the largest icons are about that wide at full zoom
const ART_LEVELS = Math.log2(ART_SIZE) + 1;
const SPARE_ARTS = 8; // room for the icons an editor adds before the textures have to be made anew
const BLEED = 0.25; // of the frame on each side, for art that may leave its frame

const CAMERA = /* glsl */ `#version 300 es
  uniform vec3 camera; // scale, x, y
  uniform vec2 view; // the map window, px
  vec4 project(vec2 point) {
    vec2 place = (point * camera.x + camera.yz) / view * 2.0 - 1.0;
    return vec4(place.x, -place.y, 0, 1);
  }`;

const ICON_SHADERS = [
  /* glsl */ `${CAMERA}
  in vec4 icon; // x, y, size, art
  out vec3 place;
  void main() {
    vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
    place = vec3(corner, icon.w);
    gl_Position = project(icon.xy + corner * icon.z);
  }`,
  /* glsl */ `#version 300 es
  precision highp float;
  precision mediump sampler2DArray;
  uniform sampler2DArray art;
  in vec3 place;
  out vec4 color;
  void main() { color = texture(art, place, -0.5); }` // half a level sharper than the default, close to vector art
];

const CLIP_SHADERS = [
  /* glsl */ `${CAMERA}
  in vec2 point;
  void main() { gl_Position = project(point); }`,
  /* glsl */ `#version 300 es
  precision lowp float;
  out vec4 color;
  void main() { color = vec4(0); }`
];

class ReliefPainterModule {
  private canvas: HTMLCanvasElement | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private icons: Mesh | null = null;
  private coast: Mesh | null = null;
  private outlines = ""; // the paths the coast is made of
  private clip: ReliefLook["clip"] = null;
  private album: Album | null = null; // new art goes here
  private shown: Album | null = null; // the icons on screen are drawn from here
  private turn = 0; // a draw waiting for its art gives way to a later one
  private last: [ReliefQuad[], ReliefLook] | null = null;

  /** Draw these icons from now on; the ones on screen stay until all the art is there */
  async show(canvas: HTMLCanvasElement, quads: ReliefQuad[], { ink, clip }: ReliefLook): Promise<void> {
    this.last = [quads, { ink, clip }];
    if (canvas !== this.canvas) this.open(canvas);
    if (!this.gl) return;

    const turn = ++this.turn;
    const album = this.collectArt(new Set(quads.map(quad => quad.symbol)), ink);
    const waiting = Array.from(album.arts.values(), art => art.drawn).filter(Boolean);
    if (waiting.length) await Promise.all(waiting);
    if (turn !== this.turn || !this.gl) return;

    const data = new Float32Array(quads.length * 4);
    quads.forEach(({ symbol, x, y, size }, i) => {
      const bleed = hasBleed(symbol) ? size * BLEED : 0;
      data.set([x - bleed, y - bleed, size + bleed * 2, album.arts.get(symbol)!.layer], i * 4);
    });
    this.icons!.fill(data);
    this.setClip(clip);
    if (this.shown && this.shown !== album) this.gl.deleteTexture(this.shown.texture);
    this.shown = album;
    this.gl.bindTexture(this.gl.TEXTURE_2D_ARRAY, album.texture);
    if (!album.isScaled) this.gl.generateMipmap(this.gl.TEXTURE_2D_ARRAY);
    album.isScaled = true;
    this.paint();
    canvas.dispatchEvent(new Event("drawn"));
  }

  clear(): void {
    this.turn++;
    this.last = null;
    this.icons?.fill(new Float32Array());
    this.paint();
    this.canvas?.dispatchEvent(new Event("drawn"));
  }

  /** One frame: the whole map in one call, nothing done for each icon */
  paint(view: View = viewport, ratio = window.devicePixelRatio || 1): void {
    const { gl, canvas, icons, coast } = this;
    if (!gl || !canvas || !icons || !coast) return;

    const [width, height] = [Math.round(view.width * ratio), Math.round(view.height * ratio)];
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    if (!icons.count) return;

    if (this.clip) {
      gl.enable(gl.STENCIL_TEST);
      gl.colorMask(false, false, false, false);
      gl.stencilFunc(gl.ALWAYS, 0, 1);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.INVERT); // a point is on land when an odd number of triangles cover it
      coast.draw(view);
      gl.colorMask(true, true, true, true);
      gl.stencilFunc(gl.EQUAL, this.clip === "land" ? 1 : 0, 1);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
    }
    icons.draw(view);
    gl.disable(gl.STENCIL_TEST);
  }

  /** The relief of the whole map as a picture, for a place the canvas itself cannot be in */
  getPicture(width: number, height: number): string {
    if (!this.canvas || !this.icons?.count) return "";
    const scale = Math.min(width / options.map.graph.width, height / options.map.graph.height);
    this.paint({ x: 0, y: 0, scale, width, height }, 1);
    const picture = this.canvas.toDataURL();
    this.paint();
    return picture;
  }

  private open(canvas: HTMLCanvasElement): void {
    this.canvas = canvas;
    canvas.addEventListener("webglcontextlost", event => event.preventDefault()); // or it is never restored
    canvas.addEventListener("webglcontextrestored", () => {
      this.start(canvas);
      if (this.last) void this.show(canvas, ...this.last);
    });
    window.addEventListener("beforeprint", () => this.paint()); // the browser prints the last frame only while it is fresh
    this.start(canvas);
  }

  private start(canvas: HTMLCanvasElement): void {
    const gl = canvas.getContext("webgl2", { stencil: true, depth: false, antialias: false });
    this.gl = gl;
    this.album = this.shown = null;
    this.outlines = "";
    if (!gl) return void log.error("Relief needs WebGL2, which this browser does not provide");

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.icons = new Mesh(gl, ICON_SHADERS, { attribute: "icon", size: 4, isInstanced: true });
    this.coast = new Mesh(gl, CLIP_SHADERS, { attribute: "point", size: 2, isInstanced: false });
  }

  /** The album with a place for every symbol; the art it does not have yet is on its way */
  private collectArt(symbols: Set<string>, ink: string): Album {
    const gl = this.gl!;
    const added = [...symbols].filter(id => !this.album?.arts.has(id)).length;
    if (!this.album || this.album.arts.size + added > this.album.capacity) {
      if (this.album && this.album !== this.shown) gl.deleteTexture(this.album.texture);
      const capacity = Math.min(symbols.size + SPARE_ARTS, gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS));
      this.album = { texture: createTexture(gl, capacity), capacity, arts: new Map(), isScaled: false };
    }

    const album = this.album;
    for (const id of symbols) {
      const symbol = findEl(id);
      const known = album.arts.get(id);
      if (known?.symbol === symbol && known.ink === ink) continue;
      const art: Art = { symbol, ink, layer: known?.layer ?? album.arts.size, drawn: null };
      album.arts.set(id, art);
      art.drawn = drawArt(symbol, ink).then(picture => {
        if (album.arts.get(id) === art && this.gl === gl) upload(gl, album, art.layer, picture);
        art.drawn = null;
      });
    }
    return album;
  }

  /** The coast follows the shared outlines: rebuilt only when they are not the ones it was made of */
  private setClip(clip: ReliefLook["clip"]): void {
    this.clip = clip;
    if (!clip) return;
    const outlines = Array.from(findEl("featurePaths")?.children ?? [], path => path.getAttribute("d") ?? "");
    const key = outlines.join("");
    if (key === this.outlines) return;
    this.outlines = key;
    this.coast!.fill(fanOut(outlines));
  }
}

/** One draw call: a program and its buffer. The icon mesh repeats a square for every item, the other is plain triangles */
class Mesh {
  count = 0; // items in the buffer
  private readonly program: WebGLProgram;
  private readonly buffer: WebGLBuffer;
  private readonly array: WebGLVertexArrayObject;

  constructor(
    private readonly gl: WebGL2RenderingContext,
    shaders: string[],
    private readonly layout: { attribute: string; size: number; isInstanced: boolean }
  ) {
    this.program = gl.createProgram();
    for (const [index, source] of shaders.entries()) {
      const shader = gl.createShader(index ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(this.program, shader);
    }
    gl.linkProgram(this.program);
    if (!gl.getProgramParameter(this.program, gl.LINK_STATUS) && !gl.isContextLost())
      throw new Error(`Relief shader: ${gl.getProgramInfoLog(this.program)}`);

    this.buffer = gl.createBuffer();
    this.array = gl.createVertexArray();
    gl.bindVertexArray(this.array);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    const location = gl.getAttribLocation(this.program, layout.attribute);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, layout.size, gl.FLOAT, false, 0, 0);
    if (layout.isInstanced) gl.vertexAttribDivisor(location, 1);
  }

  fill(data: Float32Array): void {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    this.count = data.length / this.layout.size;
  }

  draw({ x, y, scale, width, height }: View): void {
    const { gl, program } = this;
    gl.useProgram(program);
    gl.bindVertexArray(this.array);
    gl.uniform3f(gl.getUniformLocation(program, "camera"), scale, x, y);
    gl.uniform2f(gl.getUniformLocation(program, "view"), width, height);
    if (this.layout.isInstanced) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);
    else gl.drawArrays(gl.TRIANGLES, 0, this.count);
  }
}

function createTexture(gl: WebGL2RenderingContext, layers: number): WebGLTexture {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, ART_LEVELS, gl.RGBA8, ART_SIZE, ART_SIZE, layers);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return texture;
}

function upload(gl: WebGL2RenderingContext, album: Album, layer: number, picture: ImageBitmap | null): void {
  album.isScaled = false;
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, album.texture);
  const place = [gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, ART_SIZE, ART_SIZE, 1, gl.RGBA, gl.UNSIGNED_BYTE] as const;
  if (picture) gl.texSubImage3D(...place, picture);
  else gl.texSubImage3D(...place, new Uint8Array(ART_SIZE * ART_SIZE * 4)); // nothing, whatever was there
  picture?.close();
}

/** A glyph is as wide as its text: its symbol lets it out of the frame */
const hasBleed = (id: string): boolean => findEl(id)?.getAttribute("overflow") === "visible";

/** The picture of a symbol with everything it refers to; null when there is nothing the browser can draw */
async function drawArt(symbol: Element | null, ink: string): Promise<ImageBitmap | null> {
  if (!symbol) return null;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const [x, y, width, height] = Icons.parseFrame(symbol.getAttribute("viewBox") ?? "") ?? [0, 0, 100, 100];
  const bleed = hasBleed(symbol.id) ? BLEED : 0;
  const frame = [x - width * bleed, y - height * bleed, width * (1 + bleed * 2), height * (1 + bleed * 2)];
  svg.setAttribute("viewBox", frame.join(" "));
  svg.setAttribute("width", String(ART_SIZE));
  svg.setAttribute("height", String(ART_SIZE));
  svg.setAttribute("style", ink);
  const art = svg.appendChild(document.createElementNS(svg.namespaceURI, "g"));
  for (const { name, value } of Array.from(symbol.attributes)) if (name !== "id") art.setAttribute(name, value); // its paint
  art.append(...Array.from(symbol.children, child => child.cloneNode(true)));

  try {
    addDefinitions(svg);
    await Promise.all(Array.from(svg.querySelectorAll('image[href^="http"]'), embedImage));
    const image = new Image(ART_SIZE, ART_SIZE);
    image.src = `data:image/svg+xml,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
    await image.decode();
    return await createImageBitmap(image, { premultiplyAlpha: "premultiply" });
  } catch (error) {
    log.error(`Cannot draw relief icon ${symbol.id}`, error);
    return null;
  }
}

/** Copy in what the art refers to, and what that refers to in turn */
function addDefinitions(svg: SVGSVGElement): void {
  const defs = svg.appendChild(document.createElementNS(svg.namespaceURI, "defs"));
  const seen = new Set<string>();
  const collect = (root: Element) => {
    for (const [, id] of root.outerHTML.matchAll(/(?:href="|url\((?:&quot;|["'])?)#([\w-]+)/g)) {
      if (seen.has(id)) continue;
      seen.add(id);
      const definition = svg.querySelector(`#${CSS.escape(id)}`) ? null : findEl(id);
      if (definition) collect(defs.appendChild(definition.cloneNode(true)) as Element);
    }
  };
  collect(svg);
}

/** A picture may not load anything itself, so a linked image goes in as data */
const embedImage = (image: Element): Promise<void> =>
  new Promise(resolve => {
    getBase64(image.getAttribute("href")!, data => {
      if (typeof data === "string") image.setAttribute("href", data);
      resolve();
    });
  });

export const ReliefPainter = new ReliefPainterModule();
