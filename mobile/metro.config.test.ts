/** @jest-environment ./jest/node-environment.js */
import config from "./metro.config"

// Metro puts `cacheVersion` in the key of each cached file.
it("keeps the cached files of this checkout apart from those of the others", () => {
  expect(config.cacheVersion).toContain(__dirname)
})
