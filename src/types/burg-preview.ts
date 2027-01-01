import type { Burg } from "./burg";

/** A site that draws burgs. This is all the app knows of one, whichever it is */
export interface PreviewGenerator {
  readonly name: string;
  readonly site: string; // what links to it start with, the protocol left out
  readonly canvas?: true; // its page is drawn on a canvas, which goes blank when resized
  readonly noAtlas?: true; // its page gives no picture to an Atlas page, which would wait for it in vain
  readonly resetMessage?: object; // its page zooms and pans by itself, and shows the whole burg on this message
  readonly styles?: readonly string[];
  readonly defaultStyle?: string; // no fixed default if the choice depends on the burg
  getLink(burg: Burg, style?: string): string | Promise<string>;
  /** The same page as shown in a frame */
  getFrameLink(link: string): string;
  /** Optional page that returns its drawing as an SVG message. */
  getAtlasLink?(link: string): string | undefined;
}
