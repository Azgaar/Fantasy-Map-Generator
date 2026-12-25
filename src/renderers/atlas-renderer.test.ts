// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { AtlasRenderer } from "./atlas-renderer";

const url = new URL("https://settlemaker.com/fmg?atlas=1#i=survey");
// biome-ignore lint/complexity/useLiteralKeys: private test access
const requestSvg = () => AtlasRenderer["requestSvg"](url);

function reply(source: Window, image: Blob | null, origin = url.origin) {
  window.dispatchEvent(new MessageEvent("message", { source, origin, data: { type: "settlemaker:svg", image } }));
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

it("requests the SVG from its own frame and ignores unrelated replies", async () => {
  const result = requestSvg();
  const frame = document.querySelector("iframe")!;
  const source = frame.contentWindow!;
  const post = vi.spyOn(source, "postMessage").mockImplementation(() => {});
  frame.dispatchEvent(new Event("load"));
  expect(post).toHaveBeenCalledWith({ type: "settlemaker:export-svg" }, url.origin);
  reply(window, null);
  reply(source, null, "https://other.example");
  vi.stubGlobal(
    "Image",
    class {
      decode = async () => {};
    }
  );
  const drawImage = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/jpeg;base64,example");
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-40 5 800 450"/>';
  reply(source, new Blob([svg], { type: "image/svg+xml" }));
  expect(await result).toMatchObject({ width: 1600, height: 900, credit: url.hostname });
  // Firefox squeezes an SVG with no size
  expect(decodeURIComponent(drawImage.mock.calls[0][0].src)).toMatch(/<svg [^>]*width="1600" height="900"/);
  expect(frame.isConnected).toBe(false);
});

it("gives up at once when the site is out of reach", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
  // biome-ignore lint/complexity/useLiteralKeys: private test access
  await expect(AtlasRenderer["loadPreview"](url.href, true)).rejects.toThrow("Failed to fetch");
  expect(document.querySelector("iframe")).toBeNull();
});

it("removes a silent viewer after the deadline", async () => {
  vi.useFakeTimers();
  const pending = requestSvg();
  await vi.advanceTimersByTimeAsync(20000);
  expect(await pending).toBeNull();
  expect(document.querySelector("iframe")).toBeNull();
});

it.each([null, new Blob(["<html/>"], { type: "text/html" })])(
  "cleans up when the viewer supplies no SVG (%s)",
  async image => {
    const pending = requestSvg();
    const frame = document.querySelector("iframe")!;
    reply(frame.contentWindow!, image);
    expect(await pending).toBeNull();
    expect(frame.isConnected).toBe(false);
  }
);
