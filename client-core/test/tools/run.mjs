// Runs a TypeScript tool of this folder, which reads the package's own source:
// node test/tools/run.mjs replay [name of a history]...
// node test/tools/run.mjs speed
// node test/tools/run.mjs datesSpeed
// node test/tools/run.mjs compareSpeed [runs]
// node test/tools/run.mjs examples
// CHROME=<path to a Chromium> node test/tools/run.mjs pictures [name]...
// node test/tools/run.mjs simulate [--seed number]
import { runnerImport } from "vite"

const [, , asked] = process.argv
const tools = [
  "speed",
  "datesSpeed",
  "compareSpeed",
  "examples",
  "pictures",
  "simulate",
]
const tool = tools.includes(asked) ? asked : "replay"
if (tool === "simulate") process.argv.splice(2, 1)
await runnerImport(`${import.meta.dirname}/${tool}.ts`, {
  configFile: false,
  logLevel: "error",
})
