// Runs a TypeScript tool of this folder, which reads the package's own source:
// node test/tools/run.mjs replay [name of a history]...
// node test/tools/run.mjs speed
import { runnerImport } from "vite"

const tool = process.argv[2] === "speed" ? "speed" : "replay"
await runnerImport(`${import.meta.dirname}/${tool}.ts`, {
  configFile: false,
  logLevel: "error",
})
