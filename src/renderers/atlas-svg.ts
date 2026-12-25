/** Keep the survey fragment in the frame. A fetch would only return the viewer HTML. */
export async function requestAtlasSvg(url: URL, width: number, timeout: number) {
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-scripts allow-same-origin");
  frame.style.cssText = `position: fixed; top: 0; left: 0; width: ${width}px; height: ${width}px; opacity: 0; pointer-events: none; z-index: -1`;
  const done = new AbortController();
  const { signal } = done;
  const image = new Promise<Blob | null>(resolve => {
    window.addEventListener(
      "message",
      ({ origin, source, data }) => {
        if (origin !== url.origin || source !== frame.contentWindow || data?.type !== "settlemaker:svg") return;
        const blob = data.image;
        resolve(blob instanceof Blob && blob.type === "image/svg+xml" ? blob : null);
      },
      { signal }
    );
    frame.addEventListener(
      "load",
      () => {
        frame.contentWindow?.postMessage({ type: "settlemaker:export-svg" }, url.origin);
      },
      { signal }
    );
    signal.addEventListener("abort", () => resolve(null));
  });
  const timer = setTimeout(() => done.abort(), timeout);
  frame.src = url.href;
  document.body.append(frame);
  try {
    const blob = await image;
    if (!blob) return null;
    const src = URL.createObjectURL(blob);
    try {
      const picture = new Image();
      picture.src = src;
      await picture.decode();
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = Math.max(1, Math.round((width * picture.height) / picture.width));
      canvas.getContext("2d")!.drawImage(picture, 0, 0, width, canvas.height);
      return { src: canvas.toDataURL("image/jpeg", 0.9), width, height: canvas.height, credit: url.hostname };
    } finally {
      URL.revokeObjectURL(src);
    }
  } finally {
    clearTimeout(timer);
    done.abort();
    frame.remove();
  }
}
