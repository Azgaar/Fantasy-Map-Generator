import { t } from "@/utils/i18n";

/** the Beaufort scale: the name of each force, from 0 */
export const BEAUFORT = [
  t("calm"),
  t("light air"),
  t("light breeze"),
  t("gentle breeze"),
  t("moderate breeze"),
  t("fresh breeze"),
  t("strong breeze"),
  t("near gale"),
  t("gale"),
  t("strong gale"),
  t("storm"),
  t("violent storm"),
  t("hurricane")
];

/** colours of the forces, the last one for all above: dark for the light winds of the land, bright for those of the sea */
export const BEAUFORT_COLORS = [
  "#6b7690",
  "#4a6fd8",
  "#1577d4",
  "#1fd0a8",
  "#8fd024",
  "#ffc01a",
  "#ff5f1f",
  "#e8248c",
  "#9d2cf0"
];
