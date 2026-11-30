// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { IconPictures } from "./pictures";

const svgFile = (markup: string, name = "icon.svg") => new File([markup], name, { type: "image/svg+xml" });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test("an svg becomes a picture that keeps the root's paint and frame", () => {
  const svg = new DOMParser().parseFromString(
    '<svg viewBox="0,0 1e3 1E3" fill="red" width="10"><path d="M0 0"/></svg>',
    "image/svg+xml"
  ).documentElement;
  expect(IconPictures.fromSvg(svg)).toEqual({
    kind: "svg",
    content: '<g fill="red"><path d="M0 0"/></g>',
    viewBox: "0 0 1000 1000"
  });
});

test("an uploaded svg keeps its root paint, is scoped to the icon and loses its scripts", async () => {
  const picture = await IconPictures.fromFile(
    svgFile(
      '<svg viewBox="0 0 20 20" fill="navy" stroke="#000"><style>.a{fill:red}</style><script>x()</script><path id="leaf" class="a" onclick="y()"/></svg>'
    ),
    "custom-1a2b3c4d"
  );
  expect(picture.kind).toBe("svg");
  expect(picture.viewBox).toBe("0 0 20 20"); // nothing to measure in jsdom: the file's own frame
  expect(picture.content).toMatch(/^<g fill="navy" stroke="#000" class="custom-1a2b3c4d">/); // the stylesheet's scope
  expect(picture.content).toContain('id="custom-1a2b3c4d-leaf"');
  expect(picture.content).toContain(":is(.custom-1a2b3c4d, .custom-1a2b3c4d *):is(.custom-1a2b3c4d-a) { fill: red; }");
  expect(picture.content).not.toContain("script");
  expect(picture.content).not.toContain("onclick");
});

test.each(["#root", "svg"])("an uploaded svg keeps paint applied by its %s root selector", async selector => {
  const picture = await IconPictures.fromFile(
    svgFile(`<svg id="root" viewBox="0 0 20 20"><style>${selector} {fill:red}</style><path d="M0 0h20v20z"/></svg>`),
    "custom-1a2b3c4d"
  );
  const host = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  host.innerHTML = picture.content;
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(host.querySelector("style")!.textContent!);
  const rule = sheet.cssRules[0] as CSSStyleRule;

  expect(rule.style.fill).toBe("red");
  expect(host.firstElementChild!.matches(rule.selectorText)).toBe(true);
  expect(host.matches(rule.selectorText)).toBe(false);
});

test("oversize files and files that are not images are refused with a message for the author", async () => {
  await expect(IconPictures.fromFile(svgFile(`<svg>${" ".repeat(200_001)}</svg>`), "custom-a")).rejects.toThrow(
    "limit is 200 kB"
  );
  await expect(IconPictures.fromFile(svgFile("not markup"), "custom-a")).rejects.toThrow("not a valid SVG");
  const text = new File(["hello"], "notes.txt", { type: "text/plain" });
  await expect(IconPictures.fromFile(text, "custom-a")).rejects.toThrow("not an image");
  const huge = new File([new Uint8Array(2_000_001)], "photo.png", { type: "image/png" });
  await expect(IconPictures.fromFile(huge, "custom-a")).rejects.toThrow("limit is 2 MB");
});

test("the emblem profile accepts larger SVGs and applies its own input limit", async () => {
  const large = svgFile(`<svg viewBox="0 0 100 100"><path d="M0 0"/>${" ".repeat(210_000)}</svg>`);
  await expect(IconPictures.fromFile(large, "custom-a", "icon")).rejects.toThrow("limit is 200 kB");
  await expect(IconPictures.fromFile(large, "custom-a", "emblem")).resolves.toMatchObject({ kind: "svg" });
  const huge = new File([new Uint8Array(10_000_001)], "photo.png", { type: "image/png" });
  await expect(IconPictures.fromFile(huge, "custom-a", "emblem")).rejects.toThrow("limit is 10 MB");
});

test("a link must be a web address that opens an image; unreadable pixels keep the whole box", async () => {
  await expect(IconPictures.fromLink("javascript:alert(1)")).rejects.toThrow("http:// or https://");
  await expect(IconPictures.fromLink("ftp://a.b/c.png")).rejects.toThrow("http:// or https://");

  // an image that loads, from a site that does not share its pixels
  class LoadingImage {
    naturalWidth = 64;
    naturalHeight = 32;
    crossOrigin = "";
    onload: (() => void) | null = null;
    set src(_url: string) {
      queueMicrotask(() => this.onload?.());
    }
  }
  vi.stubGlobal("Image", LoadingImage);
  expect(await IconPictures.fromLink(" https://a.b/c.png ")).toEqual({
    kind: "image",
    content: "https://a.b/c.png",
    viewBox: "0 0 100 100"
  });

  class FailingImage {
    onerror: (() => void) | null = null;
    set src(_url: string) {
      queueMicrotask(() => this.onerror?.());
    }
  }
  vi.stubGlobal("Image", FailingImage);
  await expect(IconPictures.fromLink("https://a.b/page.html")).rejects.toThrow("does not open an image");
});
