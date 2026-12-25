// Too long for the normal run, which matches `.test.ts` only.
module.exports = {
  ...require("../../jest.config"),
  rootDir: "../..",
  testMatch: ["**/tools/simulator/*.e2e-spec.ts"],
}
