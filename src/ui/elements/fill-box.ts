// <fill-box> — a small clickable swatch previewing a fill style (color or hatch)

import { sentences, t } from "@/utils/i18n";
import { addStyle } from "@/utils/node-utils";

addStyle(
  "fill-box",
  /* css */ `
  fill-box:not([disabled]) {
    cursor: pointer;
  }

  fill-box > svg {
    vertical-align: middle;
    pointer-events: none;
  }

  fill-box > svg > rect {
    stroke: #666666;
    stroke-width: 2;
  }
`
);

const template = document.createElement("template");
template.innerHTML = /* html */ `
  <svg>
    <rect x="0" y="0" width="100%" height="100%">
  </svg>
`;

class FillBox extends HTMLElement {
  constructor() {
    super();

    this.appendChild(template.content.cloneNode(true));
    this.querySelector("rect")?.setAttribute("fill", this.fill);
    this.querySelector("svg")?.setAttribute("width", this.size);
    this.querySelector("svg")?.setAttribute("height", this.size);
  }

  connectedCallback() {
    if (this.hasAttribute("disabled")) return; // nothing to click: what holds the box describes it
    this.dataset.tip ||= sentences(t("Fill style"), t("Click to change"));
  }

  get fill(): string {
    return this.getAttribute("fill") || "#333";
  }

  set fill(newFill: string) {
    this.setAttribute("fill", newFill);
    this.querySelector("rect")?.setAttribute("fill", newFill);
  }

  get size(): string {
    return this.getAttribute("size") || "1em";
  }
}

// cannot use Shadow DOM here as need an access to svg hatches
customElements.define("fill-box", FillBox);

export type FillBoxElement = InstanceType<typeof FillBox>;
