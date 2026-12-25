const app = require("../../jest.config")

// Too long for the normal run, which matches `.test.ts` only.
module.exports = {
  ...app,
  rootDir: "../..",
  testMatch: ["**/tools/simulator/*.e2e-spec.ts"],
  moduleNameMapper: {
    ...app.moduleNameMapper,
    "^vite$": "<rootDir>/tools/simulator/vite.ts",
  },
}
