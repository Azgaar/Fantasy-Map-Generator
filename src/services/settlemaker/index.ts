import type { Burg } from "@/model/political/burgs-generator";

const endpoint = new URL("https://settlemaker.com/fmg");

let preview: Promise<typeof import("./preview")> | undefined;
function loadPreview() {
  preview ??= import("./preview").catch(error => {
    preview = undefined;
    throw error;
  });
  return preview;
}

class SettlemakerService {
  async getPreview(burg: Burg) {
    const { encodeBurg } = await loadPreview();
    const encoded = await encodeBurg(burg);
    const link = `${endpoint.href}${encoded.length > 8192 ? "#" : "?"}i=${encoded}`;
    return { link, preview: link };
  }

  isPreview(url: string): boolean {
    return url.split(/[?#]/, 1)[0] === endpoint.href;
  }

  resetCamera(frame: HTMLIFrameElement): void {
    if (this.isPreview(frame.src))
      frame.contentWindow?.postMessage({ type: "settlemaker:reset-camera" }, endpoint.origin);
  }
}

export const Settlemaker = new SettlemakerService();

if (typeof window !== "undefined" && typeof Worker !== "undefined")
  window.addEventListener("map:generated", () => {
    loadPreview()
      .then(({ prepareWater }) => prepareWater())
      .catch(error => console.warn("Settlemaker survey preparation failed", error));
  });
