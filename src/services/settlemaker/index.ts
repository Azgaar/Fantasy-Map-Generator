import type { Burg } from "@/model/political/burgs-generator";

const endpoint = new URL("https://settlemaker.com/fmg");

class SettlemakerService {
  async getPreview(burg: Burg) {
    const { encodeBurg } = await import("./preview");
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
