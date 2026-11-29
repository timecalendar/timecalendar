"use strict"

const { createRequire } = require("node:module")

const jestExpoRequire = createRequire(require.resolve("jest-expo/package.json"))
const { TestEnvironment: NodeEnvironment } = jestExpoRequire(
  "jest-environment-node",
)

// Mirrors jest-expo's ReactNativeEnvironment patch for Jest 30:
// Runtime.resetModules() calls moduleMocker.clearMocksOnScope(global), which
// would otherwise read Expo Winter's lazy global getters (`fetch`,
// `structuredClone`, ...) after test teardown and throw
// `You are trying to require a file outside of the scope of the test code`.
function clearMocksOnScope(scope) {
  for (const key of Object.keys(scope)) {
    const descriptor = Object.getOwnPropertyDescriptor(scope, key)
    if (!descriptor || typeof descriptor.get === "function") {
      continue
    }
    const value = descriptor.value
    if (
      value != null &&
      (typeof value === "object" || typeof value === "function") &&
      "_isMockFunction" in value &&
      this.isMockFunction(value) &&
      typeof value.mockClear === "function"
    ) {
      value.mockClear()
    }
  }
}

class ExpoSafeNodeEnvironment extends NodeEnvironment {
  constructor(config, context) {
    super(config, context)
    this.moduleMocker.clearMocksOnScope = clearMocksOnScope
  }
}

module.exports = ExpoSafeNodeEnvironment
module.exports.TestEnvironment = ExpoSafeNodeEnvironment
