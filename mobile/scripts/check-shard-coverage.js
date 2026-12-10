// The coverage gate for the sharded UTC Jest run in ci-mobile.yml.
//
// Each `--shard=i/n` run sees only its slice of the suite, so jest.config.js's
// coverageThreshold cannot be applied per shard: every shard would miss it. The
// shards run with the threshold disabled and write coverage-final.json; this
// script merges those maps and applies the same coverageThreshold to the merged
// map through Jest's own CoverageReporter threshold logic, so the groups (global
// pool, glob keys, path keys) mean exactly what they mean in a single `jest
// --coverage` run.
//
// Usage (from mobile/): node scripts/check-shard-coverage.js --shards <n> <coverage-final.json>...
const fs = require("node:fs")
const path = require("node:path")
const { CoverageReporter } = require("@jest/reporters")
const libCoverage = require("istanbul-lib-coverage")

function mergeCoverage(files) {
  const map = libCoverage.createCoverageMap({})
  for (const file of files) {
    map.merge(JSON.parse(fs.readFileSync(file, "utf8")))
  }
  return map
}

// Threshold keys resolve against the working directory, as in a Jest run.
function thresholdErrors(map, coverageThreshold) {
  const reporter = new CoverageReporter({ coverageThreshold }, {})
  if (typeof reporter._checkThreshold !== "function") {
    throw new Error(
      "@jest/reporters no longer has CoverageReporter#_checkThreshold; update scripts/check-shard-coverage.js",
    )
  }
  reporter.log = () => {}
  reporter._checkThreshold(map)
  const error = reporter.getLastError()
  return error ? error.message.split("\n") : []
}

function main(argv) {
  const shardsFlag = argv.indexOf("--shards")
  const shards = Number(argv[shardsFlag + 1])
  const files = argv.filter((_, i) => i !== shardsFlag && i !== shardsFlag + 1)
  if (shardsFlag === -1 || !Number.isInteger(shards) || shards < 1) {
    console.error("Usage: check-shard-coverage.js --shards <n> <file>...")
    return 2
  }
  if (files.length !== shards) {
    console.error(
      `Expected ${shards} shard coverage files, got ${files.length}: ${files.join(", ")}`,
    )
    return 1
  }

  const resolved = files.map((file) => path.resolve(file))
  const jestConfig = require.resolve("../jest.config")
  process.chdir(path.dirname(jestConfig))
  const { coverageThreshold } = require(jestConfig)
  const map = mergeCoverage(resolved)
  const total = map.getCoverageSummary()
  console.log(
    `Merged ${shards} shards, ${map.files().length} files: lines ${total.lines.pct}%, branches ${total.branches.pct}%`,
  )
  const errors = thresholdErrors(map, coverageThreshold)
  for (const error of errors) console.error(error)
  return errors.length === 0 ? 0 : 1
}

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2))
}

module.exports = { mergeCoverage, thresholdErrors }
