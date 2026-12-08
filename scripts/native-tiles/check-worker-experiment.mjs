import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";

const arg = name => process.argv.find(arg => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const fixture = arg("fixture");
const output = arg("output") ?? "/tmp/fmg-worker-experiment";
if (!fixture) throw new Error("Pass --fixture=/absolute/path/to/fixture.map");
await mkdir(output, { recursive: true });
const steps = process.argv.includes("--cached")
  ? [
      ["cache-15x", "check-cached-relief.mjs", ["--scale=15"]],
      ["cache-20x", "check-cached-relief.mjs", ["--scale=20"]],
      ["motion-15x", "profile-worker-handoff.mjs", ["--cached", "--headed", "--dense", "--scale=12", "--pan=400"]],
      ["motion-20x", "profile-worker-handoff.mjs", ["--cached", "--headed", "--dense", "--scale=16", "--pan=400"]]
    ]
  : process.argv.includes("--deep")
    ? [
        ["prepared-checks-12x", "check-prepared-relief.mjs", ["--scale=12"]],
        ["prepared-checks-20x", "check-prepared-relief.mjs", ["--scale=20"]],
        ["deep-8x", "profile-worker-handoff.mjs", ["--prepared", "--headed", "--dense", "--scale=8", "--pan=400"]],
        ["deep-12x", "profile-worker-handoff.mjs", ["--prepared", "--headed", "--dense", "--scale=12", "--pan=400"]],
        ["deep-16x", "profile-worker-handoff.mjs", ["--prepared", "--headed", "--dense", "--scale=16", "--pan=400"]]
      ]
    : process.argv.includes("--prepared")
      ? [
          ["prepared-checks", "check-prepared-relief.mjs", []],
          ["zoom-prepared", "check-zoom-surface.mjs", ["--prepared"]],
          ["motion-headless", "profile-worker-handoff.mjs", ["--prepared"]],
          ["motion-headed", "profile-worker-handoff.mjs", ["--prepared", "--headed"]]
        ]
      : [
          ["worker-checks", "check-worker-relief.mjs", []],
          ["zoom-worker", "check-zoom-surface.mjs", ["--worker"]],
          ["motion-headless", "profile-worker-handoff.mjs", []],
          ["motion-headed", "profile-worker-handoff.mjs", ["--headed"]]
        ];
const results = [];
for (const [name, script, flags] of steps) {
  const args = [`scripts/native-tiles/${script}`, `--fixture=${fixture}`, `--output=${output}/${name}`, ...flags];
  let log = "";
  const started = new Date().toISOString();
  const child = spawn(process.execPath, args, { stdio: ["ignore", "pipe", "pipe"] });
  for (const stream of [child.stdout, child.stderr])
    stream.on("data", data => {
      log += data;
      process.stdout.write(data);
    });
  const code = await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", resolve);
  });
  await writeFile(`${output}/${name}.log`, log);
  results.push({ name, args, started, finished: new Date().toISOString(), code });
  await writeFile(`${output}/suite.json`, JSON.stringify(results, null, 2));
  if (code !== 0) throw new Error(`${name} failed; see ${output}/${name}.log`);
}
