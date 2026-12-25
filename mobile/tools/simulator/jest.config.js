const app = require("../../jest.config")

// Too long for the normal run, which matches `.test.ts` only.
module.exports = {
  ...app,
  rootDir: "../..",
  testMatch: ["**/tools/simulator/*.e2e-spec.ts"],
  // One test plays all the random scripts.
  testTimeout: 60 * 60 * 1000,
  moduleNameMapper: {
    ...app.moduleNameMapper,
    "^vite$": "<rootDir>/tools/simulator/vite.ts",
  },
}
