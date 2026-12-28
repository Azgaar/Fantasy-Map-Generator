// Drawings of the page, as emblems, as pictures. The browser takes milliseconds to make one, so a moving map does with those it has
import { IconSets } from "@/model/icon-sets";
import { Icons } from "@/model/icons";
import { loadSvgPicture } from "@/renderers/svg-picture";
import { log } from "@/utils/logger";
import { createEl, findEl } from "@/utils/node-utils";
import { minmax } from "@/utils/number-utils";

interface Picture {
  look: string; // the drawing and the ink it is in
  ink: string;
  side: number; // px
  bitmap: ImageBitmap | null; // the one before it, until it is drawn
}

interface PictureNeeds {
  side: number; // px on the screen
  ink: string; // css
  atRest: boolean;
}

const [MIN_SIDE, MAX_SIDE] = [32, 2048];
const SPARE = 2; // drawn larger than needed, to stay sharp for a part of a zoom
const LANES = 4; // drawn at a time, for the map to move on meanwhile
const MAX_PIXELS = 32_000_000; // the pictures out of view go beyond that

export class SvgPictures {
  private readonly pictures = new Map<string, Picture>(); // by the id of the drawing
  private readonly waiting = new Map<string, Picture>();
  private busy = 0;

  /** `onDrawn` is called for every new picture */
  constructor(private readonly onDrawn: () => void) {}

  get(id: string): ImageBitmap | null {
    return this.pictures.get(id)?.bitmap ?? null;
  }

  /** Have a drawing of the page as a picture. One for another size is made only for a map at rest */
  request(id: string, { side, ink, atRest }: PictureNeeds): void {
    const drawing = findEl(id);
    if (!drawing) return;
    const look = `${ink} ${drawing.dataset.coa}`;
    const best = minmax(2 ** Math.ceil(Math.log2(side * SPARE)), MIN_SIDE, MAX_SIDE);
    const known = this.pictures.get(id);
    const isFit = known && known.side >= Math.min(side, best) && known.side <= best * 4;
    if (known?.look === look && (isFit || !atRest)) return;

    const picture = { look, ink, side: best, bitmap: known?.bitmap ?? null };
    this.pictures.set(id, picture);
    this.waiting.set(id, picture);
    this.drawNext();
  }

  /** Have the pictures with an icon made anew */
  expire(icon: string): void {
    for (const picture of this.pictures.values()) if (picture.look.includes(icon)) picture.look = "";
  }

  /** Let go of pictures that are not shown, the oldest first */
  trim(shown: ReadonlySet<string>): void {
    let pixels = 0;
    for (const { side } of this.pictures.values()) pixels += side ** 2;
    for (const [id, { side }] of this.pictures) {
      if (pixels <= MAX_PIXELS) return;
      if (shown.has(id)) continue;
      this.remove(id);
      pixels -= side ** 2;
    }
  }

  clear(): void {
    for (const id of this.pictures.keys()) this.remove(id);
  }

  private remove(id: string): void {
    this.get(id)?.close();
    this.pictures.delete(id);
    this.waiting.delete(id);
  }

  private drawNext(): void {
    for (const [id, picture] of this.waiting) {
      if (this.busy === LANES) return;
      this.waiting.delete(id);
      this.busy++;
      void this.draw(id, picture).finally(() => {
        this.busy--;
        this.drawNext();
        this.onDrawn();
      });
    }
  }

  private async draw(id: string, picture: Picture): Promise<void> {
    try {
      const bitmap = await this.load(id, picture);
      if (this.pictures.get(id) !== picture) return bitmap?.close(); // a later one is on its way
      if (!bitmap) picture.look = "";
      else {
        picture.bitmap?.close();
        picture.bitmap = bitmap;
      }
    } catch (error) {
      log.error(`Cannot draw ${id}`, error);
    }
  }

  /** Null when the drawing has left the page meanwhile */
  private async load(id: string, { side, ink }: Picture): Promise<ImageBitmap | null> {
    const icons = findEl(id)?.outerHTML.matchAll(/href="#([\w-]+)/g) ?? [];
    await Icons.loadAll([...icons].flatMap(([, icon]) => IconSets.setForId(icon) ?? []));
    if (!findEl(id)) return null;
    const svg = createEl<SVGSVGElement>("svg", "", { viewBox: "0 0 200 200", style: ink });
    svg.innerHTML = `<use href="#${id}" width="200" height="200"/>`;
    return createImageBitmap(await loadSvgPicture(svg, side, side));
  }
}
