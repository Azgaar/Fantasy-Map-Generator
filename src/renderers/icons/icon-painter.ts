// The icons of a layer on its canvas: every icon is an instance of one square, the clip is a stencil
import { type View, viewport } from "@/renderers/viewport/viewport";
import { log } from "@/utils/logger";
import { findEl } from "@/utils/node-utils";
import { IconAlbum } from "./icon-album";
import type { Art } from "./icon-art";
import { Mesh } from "./mesh";
import { fanOut } from "./outline-fan";

/** An icon on the map: its art around a point */
export interface Sprite {
  id: string | number;
  x: number;
  y: number;
  scale: number; // of the units of the art, in map units
  art: Art;
}

export interface IconLook {
  ink: string; // css the art inherits
  clip: "land" | "water" | null; // the part of the map the icons are shown on
}

const MAX_ZOOM = 20;
const PICTURE_SIDES = [64, 128, 256, 512]; // px, of the art in a texture

const CAMERA = /* glsl */ `#version 300 es
  uniform vec3 camera; // scale, x, y
  uniform vec2 view; // the map window, px
  vec4 project(vec2 point) {
    vec2 place = (point * camera.x + camera.yz) / view * 2.0 - 1.0;
    return vec4(place.x, -place.y, 0, 1);
  }`;

const ICON_SHADERS = [
  /* glsl */ `${CAMERA}
  uniform float size; // of every icon, around its point
  in vec3 icon; // x, y, art
  in vec3 box; // around the point: left, top, side
  out vec3 place;
  void main() {
    vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
    place = vec3(corner, icon.z);
    gl_Position = project(icon.xy + (box.xy + corner * box.z) * size);
  }`,
  /* glsl */ `#version 300 es
  precision highp float;
  precision mediump sampler2DArray;
  uniform sampler2DArray art;
  in vec3 place;
  out vec4 color;
  void main() { color = texture(art, place, -0.5); }` // half a level sharper than the default, close to vector art
] as const;

const CLIP_SHADERS = [
  /* glsl */ `${CAMERA}
  in vec2 point;
  void main() { gl_Position = project(point); }`,
  /* glsl */ `#version 300 es
  precision lowp float;
  out vec4 color;
  void main() { color = vec4(0); }`
] as const;

export class IconPainter {
  private gl: WebGL2RenderingContext | null = null;
  private icons: Mesh | null = null;
  private coast: Mesh | null = null;
  private outlines = ""; // the paths the coast is made of
  private clip: IconLook["clip"] = null;
  private album: IconAlbum | null = null; // new art goes here
  private shown: IconAlbum | null = null; // the icons on screen are drawn from here
  private turn = 0; // a draw waiting for its art gives way to a later one
  private last: [Sprite[], IconLook] | null = null;

  /** `getSize` is how large the icons are at a zoom scale, of their own size */
  constructor(
    readonly canvas: HTMLCanvasElement,
    private readonly getSize: (scale: number) => number
  ) {
    canvas.addEventListener("webglcontextlost", event => event.preventDefault()); // or it is never restored
    canvas.addEventListener("webglcontextrestored", () => {
      this.start();
      if (this.last) void this.show(...this.last);
    });
    window.addEventListener("beforeprint", () => this.paint()); // the browser prints the last frame only while it is fresh
    this.start();
  }

  /** Draw these icons from now on; the ones on screen stay until all the art is there */
  async show(sprites: Sprite[], look: IconLook): Promise<void> {
    this.last = [sprites, look];
    if (!this.gl) return;

    const turn = ++this.turn;
    const album = this.openAlbum(sprites, look.ink);
    const waiting = album.collect([...new Set(sprites.map(({ art }) => art))], look.ink);
    if (waiting) await waiting;
    if (turn !== this.turn || !this.gl) return;

    this.icons!.fill(this.toItems(sprites, album, look.ink));
    this.setClip(look.clip);
    if (this.shown !== album) this.shown?.delete();
    this.shown = album;
    this.paint();
    this.canvas.dispatchEvent(new Event("drawn"));
  }

  clear(): void {
    this.turn++;
    this.last = null;
    this.icons?.fill(new Float32Array());
    this.paint();
    this.canvas.dispatchEvent(new Event("drawn"));
  }

  /** One frame: the whole map in one call, nothing done for each icon */
  paint(view: View = viewport, ratio = window.devicePixelRatio || 1): void {
    const { gl, canvas, icons, coast } = this;
    if (!gl || !icons || !coast) return;

    const [width, height] = [Math.round(view.width * ratio), Math.round(view.height * ratio)];
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    if (icons.isEmpty) return;

    const camera = { camera: [view.scale, view.x, view.y], view: [view.width, view.height] };
    if (this.clip) {
      gl.enable(gl.STENCIL_TEST);
      gl.colorMask(false, false, false, false);
      gl.stencilFunc(gl.ALWAYS, 0, 1);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.INVERT); // a point is on land when an odd number of triangles cover it
      coast.draw(camera);
      gl.colorMask(true, true, true, true);
      gl.stencilFunc(gl.EQUAL, this.clip === "land" ? 1 : 0, 1);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
    }
    this.shown!.bind();
    icons.draw({ ...camera, size: [this.getSize(view.scale)] });
    gl.disable(gl.STENCIL_TEST);
  }

  /** The icons of the whole map as a picture, for a place the canvas itself cannot be in */
  getPicture(width: number, height: number): string {
    if (!this.gl || this.icons!.isEmpty) return "";
    const scale = Math.min(width / options.map.graph.width, height / options.map.graph.height);
    this.paint({ x: 0, y: 0, scale, width, height }, 1);
    const picture = this.canvas.toDataURL();
    this.paint();
    return picture;
  }

  private start(): void {
    const gl = this.canvas.getContext("webgl2", { stencil: true, depth: false, antialias: false });
    this.gl = gl;
    this.album = this.shown = null;
    this.outlines = "";
    if (!gl) return void log.error("Map icons need WebGL2, which this browser does not provide");

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.icons = new Mesh(gl, ICON_SHADERS, { attributes: { icon: 3, box: 3 }, isInstanced: true });
    this.coast = new Mesh(gl, CLIP_SHADERS, { attributes: { point: 2 }, isInstanced: false });
  }

  /** The album with room for the art of these icons, sharp enough at the closest zoom */
  private openAlbum(sprites: Sprite[], ink: string): IconAlbum {
    const arts = new Map<Art, number>(); // with the side it is drawn at
    for (const { art, scale } of sprites) arts.set(art, Math.max(arts.get(art) ?? 0, scale * art.side));
    const pixels = Math.max(0, ...arts.values()) * this.getSize(MAX_ZOOM) * MAX_ZOOM * (window.devicePixelRatio || 1);
    const side = PICTURE_SIDES.find(side => side >= pixels) ?? PICTURE_SIDES.at(-1)!;

    if (this.album && this.album.side >= side && this.album.hasRoomFor([...arts.keys()], ink)) return this.album;
    if (this.album !== this.shown) this.album?.delete();
    this.album = new IconAlbum(this.gl!, side, arts.size);
    return this.album;
  }

  private toItems(sprites: Sprite[], album: IconAlbum, ink: string): Float32Array {
    const layers = new Map<Art, number>();
    const items = new Float32Array(sprites.length * 6);
    sprites.forEach(({ x, y, scale, art }, i) => {
      let layer = layers.get(art);
      if (layer === undefined) {
        layer = album.layerOf(art, ink);
        layers.set(art, layer);
      }
      items.set([x, y, layer, art.left * scale, art.top * scale, art.side * scale], i * 6);
    });
    return items;
  }

  /** The coast follows the shared outlines: rebuilt only when they are not the ones it was made of */
  private setClip(clip: IconLook["clip"]): void {
    this.clip = clip;
    if (!clip) return;
    const outlines = Array.from(findEl("featurePaths")?.children ?? [], path => path.getAttribute("d") ?? "");
    const key = outlines.join("");
    if (key === this.outlines) return;
    this.outlines = key;
    this.coast!.fill(fanOut(outlines));
  }
}
