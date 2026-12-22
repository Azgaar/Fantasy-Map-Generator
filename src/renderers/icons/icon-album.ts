// The pictures of the icons in use, as the layers of one texture array
import { findEl } from "@/utils/node-utils";
import { type Art, IconArt } from "./icon-art";

interface Page {
  definition: Element | null; // what it was drawn from: an edited custom icon gets a new one
  layer: number;
  drawn: Promise<void> | null; // null once it is in the texture
}

const SPARE_PAGES = 8; // room for the art an editor adds before an album has to be made anew

const keyOf = ({ markup, left, top, side }: Art, ink: string): string => `${ink} ${left} ${top} ${side} ${markup}`;

export class IconAlbum {
  private readonly texture: WebGLTexture;
  private readonly capacity: number;
  private readonly pages = new Map<string, Page>();
  private readonly sheet = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true })!;

  /** `side` is that of a picture, px: a power of two */
  constructor(
    private readonly gl: WebGL2RenderingContext,
    readonly side: number,
    size: number
  ) {
    this.capacity = Math.min(size + SPARE_PAGES, gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS));
    this.texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.texture);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.log2(side) + 1, gl.RGBA8, side, side, this.capacity);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  hasRoomFor(arts: readonly Art[], ink: string): boolean {
    return this.pages.size + arts.filter(art => !this.pages.has(keyOf(art, ink))).length <= this.capacity;
  }

  /** Draw what the album does not have yet; undefined when there is nothing to wait for */
  collect(arts: readonly Art[], ink: string): Promise<unknown> | undefined {
    const waiting = arts.map(art => this.add(art, ink).drawn).filter(Boolean);
    return waiting.length ? Promise.all(waiting) : undefined;
  }

  layerOf(art: Art, ink: string): number {
    return this.pages.get(keyOf(art, ink))!.layer;
  }

  /** Make it the texture the next draw reads */
  bind(): void {
    this.gl.bindTexture(this.gl.TEXTURE_2D_ARRAY, this.texture);
  }

  delete(): void {
    this.gl.deleteTexture(this.texture);
  }

  private add(art: Art, ink: string): Page {
    const key = keyOf(art, ink);
    const definition = findEl<Element>(art.symbol);
    const known = this.pages.get(key);
    if (known?.definition === definition) return known;

    const page: Page = { definition, layer: known?.layer ?? this.pages.size, drawn: null };
    this.pages.set(key, page);
    page.drawn = IconArt.load(art, ink, this.side).then(picture => {
      if (this.pages.get(key) === page) this.fill(page.layer, picture);
      page.drawn = null;
    });
    return page;
  }

  /** The browser draws every size anew: a filter on a small icon is not a small copy of one on a large icon */
  private fill(layer: number, picture: HTMLImageElement | null): void {
    const { gl, sheet } = this;
    this.bind();
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    for (let level = 0, size = this.side; size >= 1; level++, size /= 2) {
      const isFullSize = picture && !level; // it goes in as it is, which is faster
      if (!isFullSize) {
        sheet.canvas.width = sheet.canvas.height = size; // and it is blank again
        if (picture) sheet.drawImage(picture, 0, 0, size, size);
      }
      const source = isFullSize ? picture : sheet.canvas;
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, level, 0, 0, layer, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, source);
    }
  }
}
