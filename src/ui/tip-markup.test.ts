// @vitest-environment jsdom
import { expect, test } from "vitest";
import { renderTip } from "./tip-markup";

test("shows formatting, but never runs what a name from a loaded map carries", () => {
  const element = document.createElement("div");
  const name = '<img src=x onerror="window.hacked=1"><script>window.hacked=1</script><a href="javascript:1">Ark</a>';

  renderTip(element, `<b class="x" onclick="window.hacked=1">Battle</b> of ${name} &amp; Co<br>`);
  expect(element.innerHTML).toBe('<b class="x">Battle</b> of Ark &amp; Co<br>');
  expect(element.querySelector("img, script, a, [onclick]")).toBeNull();

  renderTip(
    element,
    '<svg width="1.2em" onload="window.hacked=1"><circle r="42%" fill="#fff"/><use href="#salt" x="10%"/><use href="javascript:1"/><a href="javascript:1"><text>x</text></a></svg>5'
  );
  expect(element.innerHTML).toBe(
    '<svg width="1.2em"><circle r="42%" fill="#fff"></circle><use href="#salt" x="10%"></use><use></use>x</svg>5'
  );

  renderTip(element, "Plain <text> & more");
  expect(element.textContent).toBe("Plain  & more");
  renderTip(element, "Plain text");
  expect(element.textContent).toBe("Plain text");
});
