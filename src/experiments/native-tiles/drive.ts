import { mapHistory } from "@/model/map-history";
import { Layers } from "@/renderers/layers";
import { enableAnalytical } from "./analytical-layer-host";
import { enable } from "./relief-layer-host";

let host: ReturnType<typeof enable> | undefined;
let startupFrame = 0;
let statusFrame = 0;
const abort = new AbortController();
let ready = false;
const workerDiagnostics = new URLSearchParams(location.search).get("workerDiagnostics") === "1";
const panel = document.createElement("div");
panel.id = "native-relief-controls";
panel.style.cssText =
  "position:fixed;right:12px;bottom:48px;z-index:20000;background:#fff;color:#222;padding:10px 12px;border:1px solid #888;border-radius:6px;box-shadow:0 2px 8px #0003;font:13px system-ui";
const label = document.createElement("strong");
label.textContent = "Relief prototype ";
const native = document.createElement("button");
native.textContent = "WebGL";
native.disabled = true;
const worker = document.createElement("button");
worker.textContent = "Worker";
worker.disabled = true;
const prepared = document.createElement("button");
prepared.textContent = "Prepared";
prepared.title = "Worker preparation, main-thread drawing";
prepared.disabled = true;
const cached = document.createElement("button");
cached.textContent = "Cached";
cached.title = "Reuse relief pixels while panning";
cached.disabled = true;
const svg = document.createElement("button");
svg.textContent = "SVG";
svg.disabled = true;
const status = document.createElement("span");
status.style.marginLeft = "8px";
status.textContent = "Waiting for map…";
const reliefRow = document.createElement("div");
reliefRow.dataset.layer = "relief";
reliefRow.append(label, native, prepared, cached);
if (workerDiagnostics) reliefRow.append(worker);
reliefRow.append(svg, status);
panel.append(reliefRow);
document.body.append(panel);

function start() {
  host = enable();
}
native.addEventListener("click", start);
prepared.addEventListener("click", () => {
  host = enable({ backend: "prepared" });
});
cached.addEventListener("click", () => {
  host = enable({ backend: "cached" });
});
worker.addEventListener("click", () => {
  if (workerDiagnostics) host = enable({ backend: "worker" });
});
svg.addEventListener("click", () => {
  host?.stop();
  host = undefined;
});
function onMapReady() {
  // Startup applies its layer preset after announcing the generated map.
  startupFrame = requestAnimationFrame(() => {
    ready = true;
    native.disabled = false;
    worker.disabled = false;
    prepared.disabled = false;
    cached.disabled = false;
    svg.disabled = false;
    start();
    analyticalRows.forEach(row => {
      row.start();
    });
    for (const id of ["relief", "precipitation", "population", "dialogs"]) {
      const element = document.querySelector(`#${id}`);
      if (element) observer.observe(element, { attributes: true, childList: true });
    }
    refresh();
  });
}
if (mapHistory.length) onMapReady();
else window.addEventListener("map:generated", onMapReady, { once: true });
function updateRelief() {
  if (!ready) return;
  const state = host?.status({ diagnostics: false });
  const mode =
    state?.backend === "worker"
      ? "Worker"
      : state?.backend === "prepared"
        ? "Prepared"
        : state?.backend === "cached"
          ? "Cached"
          : "WebGL";
  const text = state
    ? state.reason === "native"
      ? state.nativeEditing
        ? `${mode} · editing`
        : `${mode} active`
      : `SVG · ${state.reason}`
    : "SVG active";
  if (status.textContent !== text) status.textContent = text;
  native.setAttribute("aria-pressed", String(!!host && state?.backend === "main"));
  worker.setAttribute("aria-pressed", String(!!host && state?.backend === "worker"));
  prepared.setAttribute("aria-pressed", String(!!host && state?.backend === "prepared"));
  cached.setAttribute("aria-pressed", String(!!host && state?.backend === "cached"));
  svg.setAttribute("aria-pressed", String(!host));
}

const analyticalRows = (["precipitation", "population"] as const).map(id => {
  let host: ReturnType<typeof enableAnalytical> | undefined;
  const row = document.createElement("div");
  row.dataset.layer = id;
  row.style.marginTop = "6px";
  const label = document.createElement("strong");
  label.textContent = `${id === "population" ? "Population bars" : "Precipitation"} `;
  const status = document.createElement("span");
  status.style.marginLeft = "8px";
  const buttons = ["WebGL", "SVG", "Hide"].map(mode => {
    const button = document.createElement("button");
    button.textContent = mode;
    button.disabled = !ready;
    button.onclick = () => {
      if (mode === "Hide") Layers.hide(id);
      else if (mode === "WebGL") host = enableAnalytical(id);
      else {
        host?.stop();
        host = undefined;
        Layers.show(id);
      }
    };
    return button;
  });
  row.append(label, ...buttons, status);
  panel.append(row);
  return {
    start() {
      host = enableAnalytical(id, { show: false });
    },
    update() {
      buttons.forEach(button => {
        button.disabled = !ready;
      });
      const state = host?.status({ diagnostics: false });
      const text = !Layers.isOn(id)
        ? "Hidden"
        : host
          ? state?.reason === "native"
            ? "WebGL active"
            : `SVG · ${state?.reason}`
          : "SVG active";
      if (status.textContent !== text) status.textContent = text;
    },
    stop() {
      host?.stop();
    }
  };
});
function refresh() {
  if (statusFrame || !ready) return;
  statusFrame = requestAnimationFrame(() => {
    statusFrame = 0;
    updateRelief();
    analyticalRows.forEach(row => {
      row.update();
    });
  });
}
const observer = new MutationObserver(refresh);
const unlayers = Layers.subscribe(refresh);
for (const event of ["click", "change", "keyup"]) window.addEventListener(event, refresh, { signal: abort.signal });

import.meta.hot?.accept();
import.meta.hot?.dispose(() => {
  cancelAnimationFrame(startupFrame);
  cancelAnimationFrame(statusFrame);
  observer.disconnect();
  unlayers();
  abort.abort();
  analyticalRows.forEach(row => {
    row.stop();
  });
  window.removeEventListener("map:generated", onMapReady);
  host?.stop();
  panel.remove();
});
