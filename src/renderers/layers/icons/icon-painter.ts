// The icons of a layer on its canvas: every icon is an instance of one square
import { max } from "d3";
import { announceDrawn } from "@/renderers/canvas/timing";
import { CAMERA, getCameraUniforms, Mesh, openFrame, WebGlPainter } from "@/renderers/canvas/webgl";
import { type View, viewport } from "@/renderers/viewport/viewport";
import { type CoastSide, CoastStencil } from "./coast-stencil";
import { IconAlbum } from "./icon-album";
import type { Art } from "./icon-art";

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

interface Stage {
  icons: Mesh;
  coast: CoastStencil;
  album: IconAlbum | null; // new art goes here
  shown: IconAlbum | null; // the icons on screen are drawn from here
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

export class IconPainter extends WebGlPainter<Stage> {
  private clip: IconLook["clip"] = null;
  private turn = 0; // a draw waiting for its art gives way to a later one

  /** `getSize` is how large the icons are at a zoom scale, of their own size */
  constructor(
    canvas: HTMLCanvasElement,
    redraw: () => void,
    private readonly getSize: (scale: number) => number
  ) {
    super(canvas, redraw, { stencil: true });
  }

  /** Draw these icons from now on; the ones on screen stay until all the art is there */
  async show(sprites: Sprite[], { ink, clip }: IconLook): Promise<void> {
    const { stage } = this;
    if (!stage) return;
    const { icons, coast } = stage;
    const turn = ++this.turn;
    const arts = [...new Set(sprites.map(({ art }) => art))];
    const album = this.openAlbum(stage, arts, this.getPictureSide(sprites), ink);
    const layers = await album.collect(arts);
    if (turn !== this.turn || stage !== this.stage) return;

    const items = new Float32Array(sprites.length * 6);
    sprites.forEach(({ x, y, scale, art }, i) => {
      items.set([x, y, layers.get(art)!, art.left * scale, art.top * scale, art.side * scale], i * 6);
    });
    icons.fill(items);
    if (clip) coast.update();
    this.clip = clip;
    if (stage.shown !== album) stage.shown?.delete();
    stage.shown = album;
    this.refresh();
  }

  /** Show nothing and let go of the art */
  clear(): void {
    this.turn++;
    const { stage } = this;
    if (!stage) return;
    stage.icons.fill(new Float32Array());
    stage.album?.delete();
    if (stage.shown !== stage.album) stage.shown?.delete();
    stage.album = stage.shown = null;
    this.refresh();
  }

  /** One frame: the whole map in one call, nothing done for each icon */
  paint(view: View = viewport, ratio?: number): void {
    if (!this.stage) return;
    const { gl, icons, coast, shown } = this.stage;
    openFrame(gl, view, ratio);
    if (icons.isEmpty) return;

    const camera = getCameraUniforms(view);
    if (this.clip) coast.start(this.clip, camera);
    shown!.bind();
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

  protected createStage(gl: WebGL2RenderingContext): Stage {
    const icons = new Mesh(gl, SHADERS, { attributes: { icon: 3, box: 3 }, isInstanced: true });
    return { icons, coast: new CoastStencil(gl), album: null, shown: null };
  }

  private refresh(): void {
    this.paint();
    announceDrawn(this.canvas);
  }

  /** The album in use while it suits the icons, a new one otherwise */
  private openAlbum(stage: Stage & { gl: WebGL2RenderingContext }, arts: Art[], side: number, ink: string): IconAlbum {
    if (stage.album?.suits(arts, side, ink)) return stage.album;
    if (stage.album !== stage.shown) stage.album?.delete();
    stage.album = new IconAlbum(stage.gl, arts.length, side, ink);
    return stage.album;
  }

  /** Sharp enough for the largest icon at the closest zoom */
  private getPictureSide(sprites: Sprite[]): number {
    const largest = (max(sprites, ({ scale, art }) => scale * art.side) ?? 0) * this.getSize(MAX_ZOOM) * MAX_ZOOM;
    const pixels = largest * viewport.ratio;
    return PICTURE_SIDES.find(side => side >= pixels) ?? PICTURE_SIDES.at(-1)!;
  }
}
