// The letters drawn so far, on the pages of one texture array: a new page takes the place of the oldest

/** A letter as drawn, px: what goes under all the letters of a label and, right of it at the same size, the letter itself */
interface Picture {
  left: number; // from the middle of its baseline
  top: number;
  width: number;
  height: number;
  size: number; // of the font
}

/** A letter in the atlas */
export interface Sprite extends Picture {
  page: number; // of all there have been
  layer: number; // of the texture
  u: number; // px
  v: number;
}

export const PAGE_SIDE = 1024; // px
const PAGES = 16;

export class LetterAtlas {
  isFull = false; // the letters of this frame are on all the pages
  private shelf = { page: 0, x: 0, y: 0, height: 0 }; // where the next letter goes
  private oldest = Infinity; // page with a letter of this frame

  constructor(private readonly gl: WebGL2RenderingContext) {
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, gl.createTexture());
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, PAGE_SIDE, PAGE_SIDE, PAGES);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  }

  startFrame(): void {
    this.isFull = false;
    this.oldest = Infinity;
  }

  /** Let go of all the letters */
  empty(): void {
    this.shelf = { page: this.shelf.page + PAGES, x: 0, y: 0, height: 0 };
  }

  /** The letter is in this frame: its page stays */
  keep({ page }: Sprite): void {
    this.oldest = Math.min(this.oldest, page);
  }

  /** Whether its page is still there */
  holds(sprite: Sprite | undefined): sprite is Sprite {
    return sprite !== undefined && sprite.page > this.shelf.page - PAGES;
  }

  /** Take a letter from the corner of a sheet, unless the atlas is full */
  add(sheet: OffscreenCanvas, picture: Picture): Sprite | undefined {
    const { gl } = this;
    const [width, height] = [picture.width * 2, picture.height];
    const { page, x: u, y: v, height: row } = this.findRoom(width, height);
    this.isFull ||= page - PAGES >= this.oldest;
    if (this.isFull) return undefined;
    this.shelf = { page, x: u + width, y: v, height: row };
    const layer = page % PAGES;
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, u, v, layer, width, height, 1, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
    return { ...picture, page, layer, u, v };
  }

  private findRoom(width: number, height: number) {
    let { page, x, y, height: row } = this.shelf;
    if (x + width > PAGE_SIDE) [x, y, row] = [0, y + row, 0];
    if (y + height > PAGE_SIDE) [page, x, y, row] = [page + 1, 0, 0, 0];
    return { page, x, y, height: Math.max(row, height) };
  }
}
