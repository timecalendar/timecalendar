// Reads the server with the bug `PLANTED_BUG` of bugs.js in it, or with none.
// The files stay as they are. `pnpm typecheck` checks the types, not this.
const { createHash } = require("node:crypto")
const ts = require("typescript")
const { SERVER_BUGS } = require("./bugs")

const compilerOptions = {
  module: ts.ModuleKind.CommonJS,
  target: ts.ScriptTarget.ES2022,
  // Nest reads the types of the constructors.
  emitDecoratorMetadata: true,
  experimentalDecorators: true,
  useDefineForClassFields: false,
  esModuleInterop: true,
  inlineSourceMap: true,
}

const bug = process.env.PLANTED_BUG
if (bug && !SERVER_BUGS[bug]) throw new Error(`No server bug is named ${bug}`)

/** A bug that is only half there proves nothing. */
const missing = new Set((SERVER_BUGS[bug] ?? []).map(([file]) => file))
process.on("exit", () => {
  if (missing.size === 0) return
  process.stderr.write(`${bug}: not planted in ${[...missing].join(", ")}\n`)
  process.exitCode = 1
})

const plant = (source, fileName) => {
  let planted = source
  for (const [file, find, replace] of SERVER_BUGS[bug] ?? []) {
    if (!fileName.endsWith(`/${file}`)) continue
    if (planted.split(find).length !== 2)
      throw new Error(`${bug}: not found exactly once in ${file}`)
    planted = planted.replace(find, () => replace)
    missing.delete(file)
  }
  return planted
}

module.exports = {
  getCacheKey: (source, fileName) =>
    createHash("sha256")
      .update(
        JSON.stringify([
          ts.version,
          compilerOptions,
          fileName,
          plant(source, fileName),
        ]),
      )
      .digest("hex"),
  process: (source, fileName) => ({
    code: ts.transpileModule(plant(source, fileName), {
      compilerOptions,
      fileName,
    }).outputText,
  }),
}
