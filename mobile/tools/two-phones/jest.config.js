// The normal run matches `.test.ts` only: this one needs a real server.
module.exports = {
  ...require("../../jest.config"),
  rootDir: "../..",
  testMatch: ["**/tools/two-phones/*.e2e-spec.ts"],
}
