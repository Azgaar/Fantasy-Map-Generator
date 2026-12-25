// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { requestAtlasSvg } from "./atlas-svg";

const url = new URL("https://settlemaker.com/fmg?atlas=1#i=survey");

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
  const result = requestAtlasSvg(url, 1600, 1000);
  const frame = document.querySelector("iframe")!;
  const source = frame.contentWindow!;
  const post = vi.spyOn(source, "postMessage").mockImplementation(() => {});
  frame.dispatchEvent(new Event("load"));
  expect(post).toHaveBeenCalledWith({ type: "settlemaker:export-svg" }, url.origin);
  reply(window, null);
  reply(source, null, "https://other.example");
  const createObjectURL = vi.fn(() => "blob:test");
  const revokeObjectURL = vi.fn();
  vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });
  vi.stubGlobal(
    "Image",
    class {
      width = 800;
      height = 450;
      decode = async () => {};
    }
  );
  const drawImage = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/jpeg;base64,example");
  const blob = new Blob(["<svg/>"], { type: "image/svg+xml" });
  reply(source, blob);
  expect(await result).toMatchObject({ width: 1600, height: 900, credit: url.hostname });
  expect(createObjectURL).toHaveBeenCalledWith(blob);
  expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 1600, 900);
  expect(revokeObjectURL).toHaveBeenCalledWith("blob:test");
  expect(frame.isConnected).toBe(false);
});

it("removes a silent viewer after the deadline", async () => {
  vi.useFakeTimers();
  const pending = requestAtlasSvg(url, 1600, 20000);
  await vi.advanceTimersByTimeAsync(20000);
  expect(await pending).toBeNull();
  expect(document.querySelector("iframe")).toBeNull();
});

it.each([null, new Blob(["<html/>"], { type: "text/html" })])(
  "cleans up when the viewer supplies no SVG (%s)",
  async image => {
    const pending = requestAtlasSvg(url, 1600, 1000);
    const frame = document.querySelector("iframe")!;
    reply(frame.contentWindow!, image);
    expect(await pending).toBeNull();
    expect(frame.isConnected).toBe(false);
  }
);
