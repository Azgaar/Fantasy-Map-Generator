export function mountMagnaUrbisOverlay(frame: HTMLIFrameElement): () => void {
  const origin = new URL(frame.src).origin;
  const events = new AbortController();
  const sendState = () =>
    frame.contentWindow?.postMessage(
      { type: "magna-urbis:frame-state", expanded: frame.matches(":popover-open") },
      origin
    );
  const close = () => {
    if (!frame.hasAttribute("popover")) return;
    frame.hidePopover();
    frame.removeAttribute("popover");
    sendState();
  };

  if (typeof frame.showPopover !== "function") return () => {};
  const listenerOptions = { signal: events.signal };
  window.addEventListener(
    "message",
    ({ source, origin: sender, data }) => {
      if (source !== frame.contentWindow || sender !== origin) return;
      if (data?.type === "magna-urbis:frame-ready") sendState();
      if (data?.type === "magna-urbis:frame-close") close();
      if (data?.type === "magna-urbis:frame-expand" && frame.isConnected && !frame.hasAttribute("popover")) {
        frame.popover = "manual";
        frame.showPopover();
        sendState();
      }
    },
    listenerOptions
  );
  document.addEventListener("pointerdown", close, { ...listenerOptions, capture: true });
  document.addEventListener(
    "keydown",
    event => {
      if (event.key !== "Escape" || !frame.hasAttribute("popover")) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      close();
    },
    { ...listenerOptions, capture: true }
  );

  return () => {
    events.abort();
    close();
  };
}
