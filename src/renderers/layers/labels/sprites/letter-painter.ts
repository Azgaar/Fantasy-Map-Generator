// Letters on a canvas over the map: each is an instance of one square, which the GPU turns and scales
import { sum } from "d3";
import { CAMERA, getCameraUniforms, Mesh, openFrame, WebGlPainter } from "@/renderers/canvas/webgl";
import { viewport } from "@/renderers/viewport/viewport";
import { LetterAtlas, PAGE_SIDE, type Sprite } from "./letter-atlas";

/** A letter on the map: the middle of its baseline and the way it runs */
export interface Place {
  x: number;
  y: number;
  cos: number;
  sin: number;
}

interface Stage {
  letters: Mesh;
  atlas: LetterAtlas;
}

/** Labels that are as opaque as each other */
interface Group {
  opacity: number;
  start: number; // in the items
}

const ATTRIBUTES = { place: 4, box: 4, art: 3, unit: 1 };
const LETTER_SIZE = sum(Object.values(ATTRIBUTES)); // numbers
const [WIDTH, U] = [6, 8]; // where they are among these

const SHADERS = [
  /* glsl */ `${CAMERA}
  in vec4 place; // x, y, cosine and sine of the angle
  in vec4 box; // left, top, width, height, px of the atlas
  in vec3 art; // u, v, layer
  in float unit; // map units in a px of the atlas
  out vec3 look;
  void main() {
    vec2 corner = mix(vec2(0.5), box.zw - 0.5, vec2(gl_VertexID & 1, gl_VertexID >> 1)); // or its neighbors bleed in
    vec2 at = (box.xy + corner) * unit;
    look = vec3((art.xy + corner) / ${PAGE_SIDE.toFixed(1)}, art.z);
    gl_Position = project(place.xy + vec2(at.x * place.z - at.y * place.w, at.x * place.w + at.y * place.z));
  }`,
  /* glsl */ `#version 300 es
  precision highp float;
  precision mediump sampler2DArray;
  uniform sampler2DArray atlas;
  in vec3 look;
  out vec4 color;
  void main() { color = texture(atlas, look); }`
] as const;

export class LetterPainter extends WebGlPainter<Stage> {
  private items = new Float32Array(LETTER_SIZE * 1024);
  private length = 0; // of the items in use
  private groups: Group[] = []; // the lowest first
  private labelStart = 0; // in the items
  private isFilled = false; // the mesh has the items

  /** Where the letters are drawn from; null without WebGL2 */
  get atlas(): LetterAtlas | null {
    return this.stage?.atlas ?? null;
  }

  /** Show no letters but the ones added from now on */
  clear(): void {
    this.length = this.labelStart = 0;
    this.groups = [];
    this.isFilled = false;
  }

  /** The labels added next go over the ones so far, all as opaque as this */
  startGroup(opacity: number): void {
    this.groups.push({ opacity, start: this.length });
  }

  /** Show what goes under a letter of a label; `unit` is the map units in a px of its picture */
  add(sprite: Sprite, { x, y, cos, sin }: Place, unit: number): void {
    if (this.length === this.items.length) this.grow();
    const { items } = this;
    let i = this.length;
    items[i++] = x;
    items[i++] = y;
    items[i++] = cos;
    items[i++] = sin;
    items[i++] = sprite.left;
    items[i++] = sprite.top;
    items[i++] = sprite.width;
    items[i++] = sprite.height;
    items[i++] = sprite.u;
    items[i++] = sprite.v;
    items[i++] = sprite.layer;
    items[i++] = unit;
    this.length = i;
  }

  /** Show the letters of the label over all that: no outline covers the letter next to it */
  endLabel(): void {
    const { labelStart, length } = this;
    const end = length * 2 - labelStart;
    while (end > this.items.length) this.grow();
    this.items.copyWithin(length, labelStart, length);
    for (let i = length; i < end; i += LETTER_SIZE) this.items[i + U] += this.items[i + WIDTH];
    this.length = this.labelStart = end;
  }

  paint(): void {
    if (!this.stage) return;
    const { gl, letters } = this.stage;
    if (!this.isFilled) letters.fill(this.items.subarray(0, this.length));
    this.isFilled = true;
    openFrame(gl, viewport);
    const camera = getCameraUniforms(viewport);
    this.groups.forEach(({ opacity, start }, i) => {
      const end = this.groups[i + 1]?.start ?? this.length;
      if (start === end) return;
      gl.blendColor(opacity, opacity, opacity, opacity);
      letters.draw(camera, start / LETTER_SIZE, (end - start) / LETTER_SIZE);
    });
  }

  protected createStage(gl: WebGL2RenderingContext): Stage {
    gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_SRC_ALPHA); // a letter hides its outline even when the group is faint
    const letters = new Mesh(gl, SHADERS, { attributes: ATTRIBUTES, isInstanced: true });
    return { letters, atlas: new LetterAtlas(gl) };
  }

  private grow(): void {
    const items = new Float32Array(this.items.length * 2);
    items.set(this.items);
    this.items = items;
  }
}
