// The icons of a layer on its canvas: every icon is an instance of one square
import { max } from "d3";
import { type View, viewport } from "@/renderers/viewport/viewport";
import { log } from "@/utils/logger";
import { type CoastSide, CoastStencil } from "./coast-stencil";
import { IconAlbum } from "./icon-album";
import type { Art } from "./icon-art";
import { CAMERA, getCameraUniforms, Mesh } from "./mesh";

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
  clip: CoastSide | null; // the part of the map the icons are shown on
}

/** What lives in the WebGL context and is lost with it */
interface Stage {
  gl: WebGL2RenderingContext;
  icons: Mesh;
  coast: CoastStencil;
}

const MAX_ZOOM = 20;
const PICTURE_SIDES = [64, 128, 256, 512]; // px, of the art in a texture

const SHADERS = [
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

export class IconPainter {
  private stage: Stage | null = null; // null without WebGL2
  private clip: IconLook["clip"] = null;
  private album: IconAlbum | null = null; // new art goes here
  private shown: IconAlbum | null = null; // the icons on screen are drawn from here
  private turn = 0; // a draw waiting for its art gives way to a later one

  /** `getSize` is how large the icons are at a zoom scale, of their own size */
  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly getSize: (scale: number) => number
  ) {
    canvas.addEventListener("webglcontextlost", event => event.preventDefault()); // or it is never restored
    canvas.addEventListener("webglcontextrestored", () => this.start());
    window.addEventListener("beforeprint", () => this.paint()); // the browser prints the last frame only while it is fresh
    this.start();
  }

  /** Draw these icons from now on; the ones on screen stay until all the art is there */
  async show(sprites: Sprite[], { ink, clip }: IconLook): Promise<void> {
    if (!this.stage) return;
    const { icons, coast } = this.stage;
    const turn = ++this.turn;
    const arts = [...new Set(sprites.map(({ art }) => art))];
    const album = this.openAlbum(arts, this.getPictureSide(sprites), ink);
    const layers = await album.collect(arts);
    if (turn !== this.turn) return;

    const items = new Float32Array(sprites.length * 6);
    sprites.forEach(({ x, y, scale, art }, i) => {
      items.set([x, y, layers.get(art)!, art.left * scale, art.top * scale, art.side * scale], i * 6);
    });
    icons.fill(items);
    if (clip) coast.update();
    this.clip = clip;
    if (this.shown !== album) this.shown?.delete();
    this.shown = album;
    this.refresh();
  }

  /** Show nothing and let go of the art */
  clear(): void {
    this.turn++;
    this.stage?.icons.fill(new Float32Array());
    this.album?.delete();
    if (this.shown !== this.album) this.shown?.delete();
    this.album = this.shown = null;
    this.refresh();
  }

  /** One frame: the whole map in one call, nothing done for each icon */
  paint(view: View = viewport, ratio = window.devicePixelRatio || 1): void {
    if (!this.stage) return;
    const { gl, icons, coast } = this.stage;
    const [width, height] = [Math.round(view.width * ratio), Math.round(view.height * ratio)];
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    if (icons.isEmpty) return;

    const camera = getCameraUniforms(view);
    if (this.clip) coast.start(this.clip, camera);
    this.shown!.bind();
    icons.draw({ ...camera, size: [this.getSize(view.scale)] });
    coast.stop();
  }

  /** The icons of the whole map as a picture, for a place the canvas itself cannot be in */
  getPicture(width: number, height: number): string {
    if (!this.stage || this.stage.icons.isEmpty) return "";
    const { graph } = options.map;
    const scale = Math.min(width / graph.width, height / graph.height);
    this.paint({ x: 0, y: 0, scale, width, height }, 1);
    const picture = this.canvas.toDataURL();
    this.paint();
    return picture;
  }

  private start(): void {
    this.turn++;
    this.stage = this.album = this.shown = null;
    const gl = this.canvas.getContext("webgl2", { stencil: true, depth: false, antialias: false });
    if (!gl) return void log.error("Map icons need WebGL2, which this browser does not provide");

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const icons = new Mesh(gl, SHADERS, { attributes: { icon: 3, box: 3 }, isInstanced: true });
    this.stage = { gl, icons, coast: new CoastStencil(gl) };
  }

  private refresh(): void {
    this.paint();
    this.canvas.dispatchEvent(new Event("drawn"));
  }

  /** The album in use while it suits the icons, a new one otherwise */
  private openAlbum(arts: Art[], side: number, ink: string): IconAlbum {
    if (this.album?.suits(arts, side, ink)) return this.album;
    if (this.album !== this.shown) this.album?.delete();
    this.album = new IconAlbum(this.stage!.gl, arts.length, side, ink);
    return this.album;
  }

  /** Sharp enough for the largest icon at the closest zoom */
  private getPictureSide(sprites: Sprite[]): number {
    const largest = (max(sprites, ({ scale, art }) => scale * art.side) ?? 0) * this.getSize(MAX_ZOOM) * MAX_ZOOM;
    const pixels = largest * (window.devicePixelRatio || 1);
    return PICTURE_SIDES.find(side => side >= pixels) ?? PICTURE_SIDES.at(-1)!;
  }
}
