import type { Burg } from "@/types/burg";
import type { BurgGroup } from "@/types/burg-groups";
import type { PreviewGenerator } from "@/types/burg-preview";
import { MagnaUrbis } from "./magna-urbis";
import { Settlemaker } from "./settlemaker";
import { WatabouCity, WatabouDwelling, WatabouVillage } from "./watabou";

export interface Preview {
  link: string; // the page of the burg
  frame: string; // the page to show in a frame
  generator?: PreviewGenerator; // whose page it is, none for a site the app does not know
}

/** Generators a burg group can use, by the ids stored in the group. The only place that tells them apart */
export const PREVIEW_GENERATORS: Record<string, PreviewGenerator> = {
  settlemaker: Settlemaker,
  "watabou-city": WatabouCity,
  "watabou-village": WatabouVillage,
  "watabou-dwelling": WatabouDwelling,
  "magna-urbis": MagnaUrbis
};

/** The page that draws a burg: the link the user gave it, else one of the generator its group uses */
class BurgPreviewModule {
  async get(burg: Burg): Promise<Preview | null> {
    if (burg.link) return { link: burg.link, frame: burg.link, generator: this.findBySite(burg.link) };
    const group = this.getGroup(burg);
    const generator = PREVIEW_GENERATORS[group?.preview ?? ""];
    if (!generator) return null;
    const link = await generator.getLink(burg, this.getStyle(group));
    return { link, frame: generator.getFrameLink(link), generator };
  }

  getGroup(burg: Burg): BurgGroup | undefined {
    return options.map.burgs.groups.find(({ name }) => name === burg.group);
  }

  getStyle(group?: BurgGroup): string | undefined {
    const styles = PREVIEW_GENERATORS[group?.preview ?? ""]?.styles;
    return styles?.find(style => style === group?.previewStyle) ?? styles?.[0];
  }

  private findBySite(link: string): PreviewGenerator | undefined {
    const page = link.replace(/^https?:\/\//i, "");
    return Object.values(PREVIEW_GENERATORS).find(({ site }) => page.startsWith(site));
  }
}

export const BurgPreview = new BurgPreviewModule();
