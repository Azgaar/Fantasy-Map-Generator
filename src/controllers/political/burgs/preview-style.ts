import type { PreviewGenerator } from "@/types/burg-preview";
import { t } from "@/utils/i18n";
import { capitalize } from "@/utils/string-utils";

export function previewStyleOptions(generator?: PreviewGenerator, selected?: string): string {
  if (!generator?.styles) return '<option value="">—</option>';
  const automatic = generator.defaultStyle
    ? t("Default ({{style}})", { style: capitalize(generator.defaultStyle) })
    : t("Automatic");
  const choices = generator.styles.map(style => {
    const name = style === "bw" ? t("Black and white") : capitalize(style);
    return `<option value="${style}" ${style === selected ? "selected" : ""}>${name}</option>`;
  });
  return `<option value="">${automatic}</option>${choices.join("")}`;
}

export function previewSelects(row: Element) {
  const generator = row.querySelector<HTMLSelectElement>('select[name="preview"]')!;
  const style = row.querySelector<HTMLSelectElement>('select[name="previewStyle"]')!;
  return { generator, style };
}
