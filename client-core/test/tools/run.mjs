// Runs a TypeScript tool of this folder, which reads the package's own source:
// node test/tools/run.mjs replay [name of a history]...
// node test/tools/run.mjs speed
// node test/tools/run.mjs compareSpeed [runs]
// node test/tools/run.mjs examples
import { runnerImport } from "vite"

const [, , asked] = process.argv
const tool = ["speed", "compareSpeed", "examples"].includes(asked)
  ? asked
  : "replay"
await runnerImport(`${import.meta.dirname}/${tool}.ts`, {
  configFile: false,
  logLevel: "error",
})
