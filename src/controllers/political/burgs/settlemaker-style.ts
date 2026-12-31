import { settlemakerTheme } from "@/model/options/options-schema";
import { t } from "@/utils/i18n";
import { ensureEl } from "@/utils/node-utils";
import { capitalize } from "@/utils/string-utils";

export function settlemakerStyleSelect(id: string): string {
  const selected = options.map.burgs.settlemakerTheme;
  const choices = settlemakerTheme.options.map(theme => {
    const name = theme === "bw" ? t("Black and white") : capitalize(theme);
    return `<option value="${theme}" ${theme === selected ? "selected" : ""}>${name}</option>`;
  });
  return /* html */ `<select id="${id}" aria-label="${t("Settlemaker map style")}"
    data-tip="${t("Applies to all Settlemaker previews on this map")}">
    <option value="">${t("Settlemaker default (Medieval)")}</option>
    ${choices.join("")}
  </select>`;
}

export function readSettlemakerStyle(id: string) {
  return settlemakerTheme.safeParse(ensureEl<HTMLSelectElement>(id).value).data;
}
