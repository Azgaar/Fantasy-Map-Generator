import { eraName } from "@/data/id-labels";
import { Development } from "@/model/society/development-generator";
import { t } from "@/utils/i18n";
import { rn } from "@/utils/number-utils";

/** The era of a development level, as shown; 0 is no development */
export const eraLabel = (level: number): string =>
  rn(level) ? eraName(Development.getEra(rn(level))) : t("No development");

export const developmentTip = (level: number | undefined) => {
  if (level === undefined) return "";
  return rn(level) ? t("Development: {{level}}, {{era}}", { level: rn(level), era: eraLabel(level) }) : eraLabel(0);
};
