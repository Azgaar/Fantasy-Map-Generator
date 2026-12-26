// The pictures of the icons in use, all in one ink, as the layers of one texture array
import { findEl } from "@/utils/node-utils";
import { type Art, IconArt } from "./icon-art";

interface Page {
  definition: Element | null; // what it was drawn from: an edited custom icon gets a new one
  layer: number;
  drawn: Promise<void>; // it is in the texture
}

const SPARE_PAGES = 8; // room for the art an editor adds before an album has to be made anew

export class IconAlbum {
  private readonly texture: WebGLTexture;
  private readonly capacity: number;
  private readonly pages = new Map<string, Page>();
  private readonly sheet = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true })!;

  /** `size` is the number of icons, `side` that of a picture, px: a power of two */
  constructor(
    private readonly gl: WebGL2RenderingContext,
    size: number,
    private readonly side: number,
    private readonly ink: string
  ) {
    this.capacity = Math.min(size + SPARE_PAGES, gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS));
    this.texture = gl.createTexture();
    this.bind();
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.log2(side) + 1, gl.RGBA8, side, side, this.capacity);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  /** Whether it can hold these icons too, in the ink and at least as large */
  suits(arts: readonly Art[], side: number, ink: string): boolean {
    const added = arts.filter(art => !this.pages.has(this.getKey(art)));
    return this.ink === ink && this.side >= side && this.pages.size + added.length <= this.capacity;
  }

  /** The layer of each icon, once all of them are drawn */
  async collect(arts: readonly Art[]): Promise<Map<Art, number>> {
    const pages = arts.map(art => this.add(art));
    await Promise.all(pages.map(({ drawn }) => drawn));
    return new Map(arts.map((art, i) => [art, pages[i].layer]));
  }

  /** Make it the texture the next draw reads */
  bind(): void {
    this.gl.bindTexture(this.gl.TEXTURE_2D_ARRAY, this.texture);
  }

  delete(): void {
    this.pages.clear(); // a picture still on its way has no page to go to
    this.gl.deleteTexture(this.texture);
  }

  private getKey({ markup, left, top, side }: Art): string {
    return `${left} ${top} ${side} ${markup}`;
  }

  private add(art: Art): Page {
    const key = this.getKey(art);
    const definition = findEl<Element>(art.symbol);
    const known = this.pages.get(key);
    if (known?.definition === definition) return known;

    const drawn = IconArt.load(art, this.ink, this.side).then(picture => {
      if (this.pages.get(key) === page) this.fill(page.layer, picture);
    });
    const page: Page = { definition, layer: known?.layer ?? this.pages.size, drawn };
    this.pages.set(key, page);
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
