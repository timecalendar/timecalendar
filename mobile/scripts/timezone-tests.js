// Selects the suites the CI time-zone legs run (testing.md → Time zones).
//
// The UTC run covers the whole suite. A non-UTC leg can only fail a suite that
// reads the process zone, so the legs run the time-sensitive slice: every suite
// under a feature that turns instants into days, hours or schedules, plus any
// other suite whose source touches dates or zones. Contract suites read source
// text and never the clock; ci-timezones.contract.test.ts is the exception
// that proves the zone reached the worker.
//
// Usage (from mobile/): node scripts/timezone-tests.js  → one path per line
const fs = require("node:fs")
const path = require("node:path")

const TIME_SENSITIVE_DIRS = [
  "src/features/activity/",
  "src/features/calendar/",
  "src/features/event-checklists/",
  "src/features/hidden-events/",
  "src/features/home/",
  "src/features/legacy-migration/",
  "src/features/notifications/",
  "src/features/personal-events/",
  "src/features/settings/",
  "src/design/field/",
]

const TIME_SENSITIVE_SOURCE =
  /new Date\b|Date\.(now|UTC|parse)|date-fns|ZonedTime|time ?zone|TimeZone|process\.env\.TZ|Intl\.DateTimeFormat|setSystemTime|toLocale(Date|Time)?String|getTimezoneOffset|toISOString|["'`]20\d\d-\d\d-\d\d/i

const ZONE_PROOF = "ci-timezones.contract.test.ts"
const SKIPPED_DIRS = new Set([
  "node_modules",
  "android",
  "ios",
  "coverage",
  ".expo",
])

function testFiles(root, dir = "") {
  return fs
    .readdirSync(path.join(root, dir), { withFileTypes: true })
    .flatMap((entry) => {
      const relative = dir ? `${dir}/${entry.name}` : entry.name
      if (entry.isDirectory()) {
        return SKIPPED_DIRS.has(entry.name) ? [] : testFiles(root, relative)
      }
      return /\.test\.(ts|tsx|js)$/.test(entry.name) ? [relative] : []
    })
}

function isTimeSensitive(file, source) {
  if (file === ZONE_PROOF) return true
  if (/\.contract\.test\./.test(file)) return false
  return (
    TIME_SENSITIVE_DIRS.some((dir) => file.startsWith(dir)) ||
    TIME_SENSITIVE_SOURCE.test(source)
  )
}

function timezoneTestFiles(root) {
  return testFiles(root)
    .filter((file) =>
      isTimeSensitive(file, fs.readFileSync(path.join(root, file), "utf8")),
    )
    .sort()
}

if (require.main === module) {
  const root = path.dirname(require.resolve("../package.json"))
  process.stdout.write(`${timezoneTestFiles(root).join("\n")}\n`)
}

module.exports = { isTimeSensitive, timezoneTestFiles }
