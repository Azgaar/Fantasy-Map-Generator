import { resolve } from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  root: "src",
  resolve: { alias: { "@": resolve("src") } },
  build: {
    outDir: "../dist/native-tiles",
    rollupOptions: { input: resolve("src/experiments/native-tiles/index.html") }
  }
});
