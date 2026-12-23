import { type Burg, Burgs } from "@/model/political/burgs-generator";
import { errorText } from "@/utils/string-utils";

interface Preview {
  link: string | null;
  preview: string | null;
  error?: string;
}

export function getBurgPreview(burg: Burg): Preview | Promise<Preview> {
  if (burg.link || options.map.burgs.groups.find(group => group.name === burg.group)?.preview !== "settlemaker")
    return Burgs.getPreview(burg);

  return import("./settlemaker/preview")
    .then(({ createSettlemakerPreview }) => createSettlemakerPreview(burg))
    .catch(error => ({ link: null, preview: null, error: errorText(error) }));
}
