const config = require("../../jest.config")

// The normal run matches `.test.ts` only: these need a real server.
module.exports = {
  ...config,
  rootDir: "../..",
  testMatch: ["**/tools/two-phones/*.e2e-spec.ts"],
  setupFilesAfterEnv: [
    ...config.setupFilesAfterEnv,
    "<rootDir>/tools/two-phones/mocks.ts",
  ],
}
