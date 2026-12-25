// Plays the scripts of client-core on the real server: see simulation.ts.
const { jest: unit } = require("../../package.json")

module.exports = {
  ...unit,
  rootDir: "../../src",
  roots: ["<rootDir>/../test/simulation"],
  testRegex: "test/simulation/simulation\\.ts$",
  transform: {
    ...unit.transform,
    "^.+\\.ts$": "<rootDir>/../test/simulation/plant-bug.js",
  },
  reporters: ["default"],
}
