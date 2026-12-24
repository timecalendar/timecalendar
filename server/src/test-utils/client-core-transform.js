// Jest reads client-core with this. ts-jest keeps one configuration for a whole
// run, and that of the server is too old for these files. Their types are
// checked in client-core.
const { createHash } = require("node:crypto")
const ts = require("typescript")

const compilerOptions = {
  module: ts.ModuleKind.CommonJS,
  target: ts.ScriptTarget.ES2022,
  esModuleInterop: true,
  inlineSourceMap: true,
}

module.exports = {
  getCacheKey: (source, fileName) =>
    createHash("sha256")
      .update(JSON.stringify([ts.version, compilerOptions, fileName, source]))
      .digest("hex"),
  process: (source, fileName) => ({
    code: ts.transpileModule(source, { compilerOptions, fileName }).outputText,
  }),
}
