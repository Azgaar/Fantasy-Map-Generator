// Pick Köppen classes: the climates a rule, a unit, a burg group or a good is tied to

import { KOPPEN_CLASSES, KOPPEN_CODES, type KoppenClass } from "@/data/koppen";
import { pickLimitation } from "@/ui/dialog/limitation-picker";

const ITEMS = KOPPEN_CODES.map((code, index) => ({
  i: index + 1,
  name: `${code}: ${KOPPEN_CLASSES[code].name}`,
  color: KOPPEN_CLASSES[code].color
}));

/** `exact`: a selection, where none is a valid choice; else a limitation, where all checked is no limitation and comes back empty */
export function pickKoppen({
  title,
  heading,
  allowed,
  exact = false,
  onApply
}: {
  title: string;
  heading: string;
  allowed: readonly KoppenClass[] | undefined;
  exact?: boolean;
  onApply: (codes: KoppenClass[]) => void;
}): void {
  pickLimitation({
    title,
    heading,
    items: ITEMS,
    allowed: allowed?.map(code => KOPPEN_CODES.indexOf(code) + 1),
    exact,
    onApply: picked => onApply(picked.map(i => KOPPEN_CODES[i - 1]))
  });
}
