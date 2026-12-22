import { loadingTip } from "@/ui/tooltips";
import { createRegistry, eager } from "@/utils/registry";
import { Save } from "./io/save";

export const Services = createRegistry(
  {
    BrowserSaves: () => import("@/services/io/browser-saves").then(m => m.BrowserSaves),
    Cloud: () => import("@/services/io/cloud").then(m => m.CloudStorage),
    ExportJson: () => import("@/services/io/export-json").then(m => m.ExportJson),
    ExportMap: () => import("@/services/io/export").then(m => m.ExportMap),
    Load: () => import("@/services/io/load").then(m => m.Load),
    Save: eager(Save), // the picker must not wait for a module download after a click
  },
  loadingTip
);
