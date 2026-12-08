import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { readFile, readdir, writeFile } from "node:fs/promises";

// Reuse the PNG decoder in the locked benchmark dependency; no production dependency.
const require = createRequire(import.meta.url);
const { PNG } = require(join(dirname(require.resolve("playwright-core/package.json")), "lib/utilsBundle.js"));
const directory = process.argv[2];
if (!directory) throw new Error("Usage: compare-relief.mjs variants-directory [reference-directory]");
const references = process.argv[3] ?? directory;
const result = [];
const cache = new Map();
async function read(path) {
  if (!cache.has(path)) cache.set(path, PNG.sync.read(await readFile(path)));
  return cache.get(path);
}
for (const file of (await readdir(directory)).sort()) {
  const match = /^(simple|colored)-(.+)-z(\d+)\.png$/.exec(file);
  if (!match || match[2].startsWith("svg-")) continue;
  const [, set, variant, scale] = match;
  const actual = await read(join(directory, file));
  for (const mode of ["speed", "auto"]) {
    const reference = await read(join(references, `${set}-svg-${mode}-z${scale}.png`));
    if (actual.width !== reference.width || actual.height !== reference.height)
      throw new Error("Different image sizes");
    let error = 0,
      darkness = 0,
      referenceDarkness = 0,
      changedPixels = 0;
    for (let i = 0; i < actual.data.length; i += 4) {
      let difference = 0;
      for (let channel = 0; channel < 3; channel++) {
        difference += Math.abs(actual.data[i + channel] - reference.data[i + channel]);
        darkness += 255 - actual.data[i + channel];
        referenceDarkness += 255 - reference.data[i + channel];
      }
      error += difference;
      changedPixels += difference > 0;
    }
    result.push({
      set,
      variant,
      scale: Number(scale),
      reference: mode,
      rgbMae: error / (actual.width * actual.height * 3),
      integratedDarknessRatio: darkness / referenceDarkness,
      changedPixels
    });
  }
}
await writeFile(join(directory, "differences.json"), JSON.stringify(result, null, 2));
console.log(`Compared ${result.length} image pairs`);
