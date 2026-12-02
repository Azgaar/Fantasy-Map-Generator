// The app's checkbox: a hidden input and its label drawing the box. class="native" on an input keeps the browser's box
import { addStyle } from "@/utils/node-utils";

addStyle(
  "checkbox",
  /* css */ `
  input[type="checkbox"].native {
    accent-color: var(--header);
    cursor: pointer;
  }

  input[type="checkbox"]:not(.native) {
    display: none;
  }

  .checkbox,
  .checkbox-label {
    cursor: pointer;
  }

  .checkbox + .checkbox-label:before {
    content: "";
    display: inline-block;
    vertical-align: bottom;
    width: 0.6em;
    height: 0.6em;
    padding: 0.2em;
    margin-right: 0.2em;
    border: 1px solid darkgrey;
    border-radius: 15%;
    background: white;
    font-family: var(--monospace);
  }

  .checkbox:checked + .checkbox-label:before,
  .checkbox:indeterminate + .checkbox-label:before {
    line-height: 0.8em;
    font-weight: bold;
    content: "✓";
    color: #333333;
  }

  .checkbox:indeterminate + .checkbox-label:before {
    content: "–";
  }
`
);

/** A checkbox with its label; `attrs` go on the input, `labelAttrs` on the label */
export function checkbox(id: string, label: string, attrs = "", labelAttrs = ""): string {
  return `<input id="${id}" class="checkbox" type="checkbox" ${attrs} /> <label for="${id}" class="checkbox-label" ${labelAttrs}>${label}</label>`;
}
