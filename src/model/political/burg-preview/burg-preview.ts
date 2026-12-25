import type { Burg } from "@/model/political/burgs-generator";
import { Settlemaker } from "./settlemaker";
import { Watabou } from "./watabou";

export interface Preview {
  link: string; // the page of the burg
  preview: string; // the page to show in a frame
}

/** Generators a burg group can use, by the ids stored in the group */
export const BURG_PREVIEWS = {
  settlemaker: "Settlemaker",
  "watabou-city": "Watabou City",
  "watabou-village": "Watabou Village",
  "watabou-dwelling": "Watabou Dwelling"
};

/** The page that draws a burg: the link the user gave it, else one of the generator its group uses */
class BurgPreviewModule {
  async get(burg: Burg): Promise<Preview | null> {
    if (burg.link) return { link: burg.link, preview: burg.link };
    if (this.getGenerator(burg) === "settlemaker") {
      const link = await Settlemaker.getLink(burg);
      return { link, preview: link };
    }
    const link = this.getShortLink(burg);
    return link ? { link, preview: `${link}&preview=1` } : null;
  }

  /** The link for a table. None for Settlemaker: its links hold the surroundings of the burg, up to 25 KB */
  getShortLink(burg: Burg): string | null {
    if (burg.link) return burg.link;
    const generator = this.getGenerator(burg);
    if (generator === "watabou-city") return Watabou.getCityLink(burg);
    if (generator === "watabou-village") return Watabou.getVillageLink(burg);
    if (generator === "watabou-dwelling") return Watabou.getDwellingLink(burg);
    return null;
  }

  private getGenerator(burg: Burg): string | undefined {
    return options.map.burgs.groups.find(({ name }) => name === burg.group)?.preview;
  }
}

export const BurgPreview = new BurgPreviewModule();
