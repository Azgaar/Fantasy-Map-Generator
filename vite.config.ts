import { fileURLToPath, URL } from "node:url";
import type { Plugin } from "vite";

/**
 * The desktop app ships the same renderer, minus the parts that only make sense on the web:
 * Google Analytics (a program that phones home on launch is a different bargain than a web page),
 * and the PWA plumbing, which `services/platform.ts` already skips under Electron
 */
const stripWebOnlyTags = {
  name: "strip-web-only-tags",
  transformIndexHtml: (html: string) =>
    html
      .replace(/<script async src="https:\/\/www\.googletagmanager\.com[^>]*><\/script>\s*/, "")
      .replace(/<script>\s*window\.dataLayer[\s\S]*?<\/script>\s*/, "")
      .replace(/<link rel="manifest"[^>]*>\s*/, "")
};

/** en.json keys every string by its English text and `t()` falls back to the key: ship only the entries that differ */
const slimEnglish: Plugin = {
  name: "slim-english",
  enforce: "pre",
  transform(code, id) {
    if (!id.endsWith("/locales/en.json")) return undefined;
    const entries = Object.entries(JSON.parse(code)).filter(([key, text]) => key !== text);
    return { code: JSON.stringify(Object.fromEntries(entries)), map: null };
  }
};

/** main.ts imports the app once the interface strings are in: these links let its chunks download meanwhile */
const preloadApp = (): Plugin => {
  let base = "/";
  return {
    name: "preload-app",
    configResolved: config => void (base = config.base),
    transformIndexHtml: {
      order: "post",
      handler(html, { bundle }) {
        const chunks = Object.values(bundle ?? {}).filter(file => file.type === "chunk");
        const app = chunks.find(chunk => chunk.facadeModuleId?.endsWith("/src/app/index.ts"));
        const files = new Set(app ? [app.fileName] : []);
        for (const file of files) chunks.find(chunk => chunk.fileName === file)?.imports.forEach(name => files.add(name));
        const fresh = [...files].filter(file => !html.includes(file)); // Vite links the entry's own imports itself
        return fresh.map(file => ({
          tag: "link",
          attrs: { rel: "modulepreload", crossorigin: true, href: base + file },
          injectTo: "head" as const
        }));
      }
    }
  };
};

export default ({ mode }: { mode: string }) => ({
  root: "./src",
  base: mode === "electron" ? "./" : process.env.NETLIFY ? "/" : "/Fantasy-Map-Generator-Renaissance/",
  plugins: [slimEnglish, preloadApp(), ...(mode === "electron" ? [stripWebOnlyTags] : [])],
  build: {
    outDir: mode === "electron" ? "../dist-electron/renderer" : "../dist",
    assetsDir: "./",
    emptyOutDir: true, // outDir sits outside root, so Vite would otherwise keep every past build's chunks
    rollupOptions: {
      output: {
        // icon-sets.ts loads each set's SVGs on demand; one chunk per set: burg styles, relief sets and charge categories are subdirectories
        manualChunks(id: string) {
          const path = id.match(/src\/assets\/icons\/(.+)\/[^/]+\.svg/)?.[1];
          if (!path) return undefined;
          const [family, set] = path.split("/");
          return family === "relief" || family === "charges" || family === "burgs"
            ? `icons-${family}-${set}`
            : `icons-${family}`;
        }
      }
    }
  },
  publicDir: "../public",
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url))
    }
  }
});
